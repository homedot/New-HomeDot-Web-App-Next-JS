"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { colors } from "@/constants/colors";
import { spacing, radius, fontSize, shadow, maxWidth } from "@/utils/size";
import Icon, { type IconName } from "@/components/Icon";
import Button from "@/components/Button";
import StoreButtons from "@/components/StoreButtons";
import LocationMapPicker, {
  type LocationValue,
} from "@/components/LocationMapPicker";
import SiteNav from "@/components/SiteNav";
import SiteFooter from "@/components/SiteFooter";
import AmbientBackground from "@/components/AmbientBackground";
import ScrollProgress from "@/components/ScrollProgress";
import LoginModal, { type LoginModalHandle } from "@/components/LoginModal";
import AvatarLightbox from "@/components/AvatarLightbox";
import ContactUpdateModal from "./ContactUpdateModal";
import AvatarCropModal from "@/components/AvatarCropModal";
import LogoutConfirmModal from "@/components/LogoutConfirmModal";
import BecomeProfessionalModal from "./BecomeProfessionalModal";
// Refer & earn (user side) — temporarily disabled, see the "invite" tab
// branch and its RailItem below.
// import InviteFriendPanel from "./InviteFriendPanel";
import HelpPanel from "./HelpPanel";
import ProfileService, { resolveLatLng } from "@/services/ProfileService";
import SwitchProfessionalService from "@/services/SwitchProfessionalService";
import { useProfileStore, deriveHasProfessionalRole } from "@/store/useProfileStore";
import { useAuthStore } from "@/store/useAuthStore";
import { useRoleSwitchStore } from "@/store/useRoleSwitchStore";
import {
  getAuthToken,
  getActiveRole,
  setActiveRole,
  type AccountRole,
} from "@/utils/authStorage";
import { loadGoogleMapsScript } from "@/utils/loadGoogleMapsScript";

const wrap: CSSProperties = {
  maxWidth,
  margin: "0 auto",
  padding: `0 ${spacing.xl}px`,
};

type MainTab = "profile" | "invite" | "help";

const fieldStyle: CSSProperties = {
  height: 46,
  border: `1.5px solid ${colors.line}`,
  borderRadius: radius.md,
  padding: "0 14px",
  fontSize: fontSize.base,
  color: colors.ink,
  outline: "none",
  width: "100%",
};

export default function ProfileScreen() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const loginModalRef = useRef<LoginModalHandle>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const profile = useProfileStore((s) => s.profile);
  const loaded = useProfileStore((s) => s.loaded);

  // Opens straight to a given tab via "?tab=help" (e.g. ProjectDetail's
  // "Facing any issue?" button) instead of always landing on "profile".
  const [tab, setTab] = useState<MainTab>(() => {
    const t = searchParams.get("tab");
    return t === "help" || t === "invite" ? t : "profile";
  });
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [avatarExpanded, setAvatarExpanded] = useState(false);
  const [removingAvatar, setRemovingAvatar] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [location, setLocation] = useState<LocationValue | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [formBaseline, setFormBaseline] = useState("");
  const [toast, setToast] = useState<{
    text: string;
    tone: "success" | "error";
  } | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [contactModal, setContactModal] = useState<"phone" | "email" | null>(
    null,
  );
  const [showBecomeProfessional, setShowBecomeProfessional] = useState(false);
  const [activeRole, setActiveRoleState] = useState<AccountRole>("user");
  const [switchingRole, setSwitchingRole] = useState(false);
  const [roleError, setRoleError] = useState<string | null>(null);

  useEffect(() => {
    if (getAuthToken()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- token lives in localStorage, a client-only system; see LoginModal's identical pattern
      setSignedIn(true);
      setActiveRoleState(getActiveRole());
      useProfileStore.getState().fetch();
    } else {
      setSignedIn(false);
    }
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const hasProfessionalRole = deriveHasProfessionalRole(profile);

  // Toggles the active role for an account that already has both — mirrors
  // homedot-mobile-app's ProfileScreen switcButton (userType.length === 2
  // branch), which calls this same endpoint with no form.
  const switchRole = async () => {
    setSwitchingRole(true);
    setRoleError(null);
    const next: AccountRole =
      activeRole === "professional" ? "user" : "professional";
    await useRoleSwitchStore.getState().runSwitch(next, async () => {
      const res = await SwitchProfessionalService.switchRole();
      if (!res.success || res.data?.status === false) {
        setRoleError(
          res.data?.message ||
            res.message ||
            "Couldn't switch modes. Please try again.",
        );
        return false;
      }
      const pair = res.data?.data?.[0];
      if (pair)
        useAuthStore
          .getState()
          .setTokens({ token: pair.token, refreshToken: pair.reToken });
      setActiveRole(next);
      setActiveRoleState(next);
      // The cached profile was fetched under the previous role's token —
      // clear it so the next screen's mount-time fetch() (guarded to run
      // once per session) actually re-runs instead of serving stale data.
      useProfileStore.getState().clear();
      useProfileStore.getState().fetch();
      if (next === "professional") router.push("/professional/dashboard");
      return true;
    });
    setSwitchingRole(false);
  };

  // Populates the edit form from the current profile — called on demand
  // (entering/cancelling edit mode) rather than synced via effect, so an
  // in-progress edit isn't clobbered if the store profile changes elsewhere.
  const resetFormFromProfile = () => {
    const nextName = profile?.name || "";
    const nextLocation: LocationValue | null = profile?.location
      ? {
          address: profile.location,
          ...resolveLatLng(profile.locationKey?.coordinates ?? [0, 0]),
        }
      : null;
    setName(nextName);
    setLocation(nextLocation);
    setFormBaseline(profileFormKey(nextName, nextLocation));
  };

  // Save is only enabled once the form actually differs from what it was
  // populated with on entering edit mode.
  const isDirty = profileFormKey(name, location) !== formBaseline;

  const goToTab = (t: MainTab) => {
    setEditing(false);
    setTab(t);
  };

  const startEdit = () => {
    resetFormFromProfile();
    setSaveError(null);
    setEditing(true);
  };

  const cancelEdit = () => {
    setEditing(false);
    setSaveError(null);
  };

  const saveEdit = async () => {
    if (!isDirty) return;
    if (!name.trim()) {
      setSaveError("Name can't be empty.");
      return;
    }
    setSaving(true);
    setSaveError(null);
    const res = await ProfileService.updateProfile({
      name: name.trim(),
      location: location?.address ?? "",
      latitude: location?.lat ?? 0,
      longitude: location?.lng ?? 0,
      google_address_string: location?.address ?? "",
    });
    setSaving(false);
    if (!res.success) {
      // Show both: the inline message (stays up while the form is still
      // open, in case the toast's 3s auto-dismiss is missed) and a toast
      // (impossible to miss even if the user isn't looking at the form).
      const message =
        res.message || "Couldn't save your changes. Please try again.";
      setSaveError(message);
      setToast({ text: message, tone: "error" });
      return;
    }
    if (profile) {
      useProfileStore.getState().setProfile({
        ...profile,
        name: name.trim(),
        location: location?.address ?? profile.location,
      });
    }
    setEditing(false);
    setToast({ text: "Profile updated successfully.", tone: "success" });
  };

  // Picking a file opens the 1:1 crop step first (mobile's
  // `allowsEditing: true, aspect: [1, 1]`); the cropped file is uploaded.
  const onAvatarSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setToast({ text: "Please choose an image file.", tone: "error" });
      return;
    }
    setCropFile(file);
  };

  const uploadAvatar = async (file: File) => {
    setUploadingAvatar(true);
    const res = await ProfileService.updateProfileImage(file);
    setUploadingAvatar(false);
    if (res.success && res.data?.data?.profileImage && profile) {
      useProfileStore
        .getState()
        .setProfile({ ...profile, profileImage: res.data.data.profileImage });
    } else if (res.success) {
      // Response didn't echo the new URL back — re-fetch to pick it up.
      useProfileStore.getState().clear();
      useProfileStore.getState().fetch();
    } else {
      setToast({
        text: res.message || "Couldn't update your photo. Please try again.",
        tone: "error",
      });
      return false;
    }
    setToast({
      text: "Profile picture updated successfully.",
      tone: "success",
    });
    return true;
  };

  const onRemoveAvatar = async () => {
    setRemovingAvatar(true);
    const res = await ProfileService.removeProfileImage();
    setRemovingAvatar(false);
    if (res.success) {
      if (profile)
        useProfileStore
          .getState()
          .setProfile({ ...profile, profileImage: undefined });
      setAvatarExpanded(false);
      setToast({ text: "Profile picture removed.", tone: "success" });
    } else {
      setToast({
        text: res.message || "Couldn't remove your photo. Please try again.",
        tone: "error",
      });
    }
  };

  const logout = async () => {
    setLoggingOut(true);
    await ProfileService.logout().catch(() => null);
    useAuthStore.getState().clearTokens();
    useProfileStore.getState().clear();
    setActiveRoleState("user");
    router.push("/");
  };

  // [0, 0] means the location was never actually geocoded (a placeholder,
  // not a real spot on Earth) — showing a map centered there would just be
  // a confusing patch of Atlantic ocean, so skip the map section entirely.
  const mapLatLng = profile?.locationKey?.coordinates
    ? resolveLatLng(profile.locationKey.coordinates)
    : null;
  const hasRealMapLocation =
    !!mapLatLng && (mapLatLng.lat !== 0 || mapLatLng.lng !== 0);

  const showLoading = signedIn && !loaded;
  const firstName = (profile?.name || "").trim().split(/\s+/)[0];
  // Edit form and Help open as a full-width panel above the tiles.
  const showPanel = editing || tab !== "profile";

  return (
    <div
      style={{
        background: colors.bg,
        color: colors.ink,
        position: "relative",
        zIndex: 0,
      }}
    >
      <AmbientBackground />
      <ScrollProgress />
      <SiteNav />
      <LoginModal ref={loginModalRef} hideTrigger />
      {avatarExpanded && profile?.profileImage && (
        <AvatarLightbox
          src={profile.profileImage}
          alt={profile.name || "Profile photo"}
          onClose={() => setAvatarExpanded(false)}
          onRemove={onRemoveAvatar}
          removing={removingAvatar}
        />
      )}
      {cropFile && (
        <AvatarCropModal
          file={cropFile}
          busy={uploadingAvatar}
          onCancel={() => setCropFile(null)}
          onConfirm={async (cropped) => {
            if (await uploadAvatar(cropped)) setCropFile(null);
          }}
        />
      )}
      {contactModal && (
        <ContactUpdateModal
          mode={contactModal}
          currentCountryCode={profile?.countryCode}
          onClose={() => setContactModal(null)}
          onSuccess={(value, cc) => {
            if (profile) {
              useProfileStore
                .getState()
                .setProfile(
                  contactModal === "phone"
                    ? { ...profile, mobile: value, countryCode: cc }
                    : { ...profile, email: value },
                );
            }
            setContactModal(null);
            // Confirm the change — the modal just closing gave no sign the
            // update went through.
            setToast({
              text:
                contactModal === "phone"
                  ? "Mobile number updated successfully."
                  : "Email ID updated successfully.",
              tone: "success",
            });
            // Mirror mobile: re-pull profile-data after a successful verify
            // so the server's canonical mobile/email/countryCode wins.
            ProfileService.getProfileDetails().then((r) => {
              if (r.success && r.data?.status && r.data.data)
                useProfileStore.getState().setProfile(r.data.data);
            });
          }}
        />
      )}
      {confirmLogout && (
        <LogoutConfirmModal
          loading={loggingOut}
          onClose={() => setConfirmLogout(false)}
          onConfirm={logout}
        />
      )}
      {showBecomeProfessional && (
        <BecomeProfessionalModal
          onClose={() => setShowBecomeProfessional(false)}
          onSuccess={(tokens) => {
            setShowBecomeProfessional(false);
            useRoleSwitchStore
              .getState()
              .runSwitch("professional", async () => {
                if (tokens)
                  useAuthStore.getState().setTokens({
                    token: tokens.token,
                    refreshToken: tokens.reToken,
                  });
                setActiveRole("professional");
                useProfileStore.getState().clear();
                router.push("/professional/dashboard");
                return true;
              });
          }}
        />
      )}

      <section
        style={{ ...wrap, paddingTop: spacing.xxl, paddingBottom: spacing.huge }}
      >
        {/* page header */}
        <div
          className="pr-in"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            flexWrap: "wrap",
            gap: spacing.md,
            marginBottom: spacing.xl,
          }}
        >
          <div>
            <nav
              aria-label="Breadcrumb"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                fontSize: fontSize.sm,
                color: colors.muted,
              }}
            >
              <button
                type="button"
                onClick={() => router.push("/")}
                aria-label="Back home"
                className="pr-crumb"
                style={{ color: "inherit", fontSize: "inherit" }}
              >
                Home
              </button>
              <Icon name="arrow" size={12} />
              <span style={{ color: colors.ink2 }}>My Profile</span>
            </nav>
            <h1
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "clamp(28px, 3.4vw, 36px)",
                fontWeight: 600,
                letterSpacing: "-0.03em",
                marginTop: 6,
              }}
            >
              My Profile
            </h1>
          </div>
          {signedIn && loaded && (
            <button
              type="button"
              onClick={() => setConfirmLogout(true)}
              disabled={loggingOut}
              className="pr-logout"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                minHeight: 44,
                padding: "0 16px",
                borderRadius: radius.full,
                fontSize: fontSize.sm,
                fontWeight: 600,
                color: "#C62F35",
              }}
            >
              <Icon name="logout" size={16} />
              {loggingOut ? "Logging out…" : "Log out"}
            </button>
          )}
        </div>

        {signedIn === false && (
          <div
            style={{
              textAlign: "center",
              padding: "70px 20px",
              border: `1px dashed ${colors.line}`,
              borderRadius: radius.lg,
              background: colors.card,
            }}
          >
            <span
              style={{
                width: 64,
                height: 64,
                borderRadius: "50%",
                background: colors.primarySoft,
                color: colors.primary,
                display: "grid",
                placeItems: "center",
                margin: "0 auto 18px",
              }}
            >
              <Icon name="user" size={28} />
            </span>
            <h3 style={{ fontSize: fontSize.lg, marginBottom: 8 }}>
              Sign in to see your profile
            </h3>
            <p
              style={{
                color: colors.muted,
                marginBottom: spacing.lg,
                maxWidth: 420,
                marginInline: "auto",
              }}
            >
              Your name, contact details and saved location live here once
              you&apos;re signed in.
            </p>
            <Button
              variant="primary"
              size="lg"
              icon={<Icon name="check" size={18} />}
              onClick={() => loginModalRef.current?.open()}
            >
              Log in
            </Button>
          </div>
        )}

        {showLoading && (
          <div
            style={{
              minHeight: "40vh",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: spacing.md,
            }}
          >
            <span
              className="animate-glow-pulse"
              style={{
                width: 60,
                height: 60,
                borderRadius: "50%",
                background: colors.primarySoft,
                color: colors.primary,
                display: "grid",
                placeItems: "center",
              }}
            >
              <Icon name="user" size={26} />
            </span>
            <p style={{ color: colors.muted, fontSize: fontSize.base }}>
              Loading your profile…
            </p>
          </div>
        )}

        {signedIn && loaded && (
          <>
            {showPanel && (
              <div
                key={`${tab}-${editing ? "edit" : "view"}`}
                className="pr-panel-in"
                style={{
                  background: colors.card,
                  border: `1px solid ${colors.line}`,
                  borderRadius: 24,
                  boxShadow: shadow.sm,
                  padding: "clamp(20px, 3vw, 30px)",
                  marginBottom: spacing.lg,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: spacing.md,
                    paddingBottom: spacing.lg,
                    marginBottom: spacing.lg,
                    borderBottom: `1px solid ${colors.line}`,
                  }}
                >
                  <h2
                    style={{
                      fontFamily: "var(--font-display)",
                      fontSize: "clamp(19px, 2.2vw, 23px)",
                      fontWeight: 600,
                      letterSpacing: "-0.02em",
                    }}
                  >
                    {editing ? "Edit Profile Information" : "Help"}
                  </h2>
                  <button
                    type="button"
                    aria-label="Close"
                    onClick={editing ? cancelEdit : () => goToTab("profile")}
                    className="pr-close"
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: "50%",
                      background: colors.bg,
                      color: colors.ink2,
                      display: "grid",
                      placeItems: "center",
                      flexShrink: 0,
                    }}
                  >
                    <Icon name="close" size={16} />
                  </button>
                </div>

                {editing ? (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: spacing.lg,
                    }}
                  >
                    {/* Email/phone go through their own OTP-verified update
                        flow (ContactUpdateModal) — their tiles below stay
                        visible while this form is open. */}
                    <label
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                      }}
                    >
                      <FieldLabel>Name</FieldLabel>
                      <input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="pr-input"
                        style={fieldStyle}
                      />
                    </label>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                      }}
                    >
                      <FieldLabel>Location</FieldLabel>
                      <LocationMapPicker
                        value={location}
                        onChange={setLocation}
                        height={200}
                      />
                    </div>
                    {saveError && (
                      <p
                        role="alert"
                        className="pr-error-in"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          color: "#C0392B",
                          fontSize: fontSize.sm,
                          background: "rgba(192,57,43,0.07)",
                          border: "1px solid rgba(192,57,43,0.2)",
                          borderRadius: radius.sm,
                          padding: "10px 12px",
                        }}
                      >
                        <Icon name="alertTriangle" size={15} />
                        {saveError}
                      </p>
                    )}
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: spacing.sm,
                      }}
                    >
                      <Button
                        variant="primary"
                        size="md"
                        onClick={saveEdit}
                        disabled={saving || !isDirty}
                        icon={
                          saving ? undefined : <Icon name="check" size={16} />
                        }
                      >
                        {saving ? "Saving…" : "Save changes"}
                      </Button>
                      <Button variant="outline" size="md" onClick={cancelEdit}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : tab === "invite" ? (
                  // Refer & earn (user side) — temporarily disabled.
                  // <InviteFriendPanel />
                  null
                ) : (
                  <HelpPanel />
                )}
              </div>
            )}

            <div className="pr-bento">
              {/* identity tile */}
              <section
                className="pr-tile pr-in pr-sp2 pr-rs2"
                style={{
                  background: `linear-gradient(150deg, ${colors.primary} 0%, ${colors.primaryDeep} 100%)`,
                  color: colors.white,
                  borderRadius: 24,
                  padding: "clamp(22px, 3vw, 30px)",
                  position: "relative",
                  overflow: "hidden",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: spacing.xl,
                  boxShadow: shadow.md,
                }}
              >
                <span
                  aria-hidden="true"
                  className="pr-orb"
                  style={{
                    position: "absolute",
                    right: -60,
                    top: -60,
                    width: 220,
                    height: 220,
                    borderRadius: "50%",
                    background: colors.accent,
                    filter: "blur(70px)",
                    opacity: 0.35,
                    pointerEvents: "none",
                  }}
                />
                <div
                  style={{
                    position: "relative",
                    display: "flex",
                    alignItems: "center",
                    gap: 18,
                    flexWrap: "wrap",
                  }}
                >
                  <div className="pr-avatar-in" style={{ position: "relative", flexShrink: 0 }}>
                    <button
                      type="button"
                      className="avatar-photo-btn"
                      aria-label={
                        profile?.profileImage
                          ? "View profile photo"
                          : "Profile photo"
                      }
                      onClick={() =>
                        profile?.profileImage && setAvatarExpanded(true)
                      }
                      disabled={!profile?.profileImage}
                      style={{
                        display: "block",
                        width: 96,
                        height: 96,
                        borderRadius: 28,
                        overflow: "hidden",
                        border: "3px solid rgba(255,255,255,0.9)",
                        background: "rgba(255,255,255,0.12)",
                        padding: 0,
                        position: "relative",
                        cursor: profile?.profileImage ? "zoom-in" : "default",
                      }}
                    >
                      {profile?.profileImage ? (
                        <>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={profile.profileImage}
                            alt=""
                            style={{
                              width: "100%",
                              height: "100%",
                              objectFit: "cover",
                              display: "block",
                            }}
                          />
                          <span
                            className="avatar-photo-hint"
                            style={{
                              position: "absolute",
                              inset: 0,
                              background: "rgba(16,28,48,0.35)",
                              display: "grid",
                              placeItems: "center",
                            }}
                          >
                            <Icon name="search" size={18} color={colors.white} />
                          </span>
                        </>
                      ) : (
                        <span
                          style={{
                            width: "100%",
                            height: "100%",
                            display: "grid",
                            placeItems: "center",
                            color: colors.white,
                          }}
                        >
                          <Icon name="user" size={40} />
                        </span>
                      )}
                      {uploadingAvatar && (
                        <span
                          aria-hidden="true"
                          style={{
                            position: "absolute",
                            inset: 0,
                            background: "rgba(16,28,48,0.55)",
                            display: "grid",
                            placeItems: "center",
                          }}
                        >
                          <span className="pr-spinner" />
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label="Change profile photo"
                      className="pr-camera-btn"
                      onClick={() => avatarInputRef.current?.click()}
                      disabled={uploadingAvatar}
                      style={{
                        position: "absolute",
                        right: -6,
                        bottom: -6,
                        width: 34,
                        height: 34,
                        borderRadius: 12,
                        background: colors.white,
                        color: colors.primary,
                        display: "grid",
                        placeItems: "center",
                        boxShadow: "0 6px 14px -6px rgba(0,0,0,0.45)",
                      }}
                    >
                      <Icon name="camera" size={15} />
                    </button>
                    <input
                      ref={avatarInputRef}
                      type="file"
                      accept="image/*"
                      onChange={onAvatarSelected}
                      style={{ display: "none" }}
                    />
                  </div>
                  <div style={{ minWidth: 0, flex: "1 1 160px" }}>
                    <span
                      style={{
                        fontSize: fontSize.sm,
                        color: "rgba(255,255,255,0.7)",
                      }}
                    >
                      {firstName ? `Welcome back, ${firstName}` : "Welcome back"}
                    </span>
                    <h2
                      style={{
                        fontFamily: "var(--font-display)",
                        fontSize: "clamp(24px, 2.8vw, 30px)",
                        fontWeight: 600,
                        letterSpacing: "-0.02em",
                        marginTop: 2,
                        wordBreak: "break-word",
                      }}
                    >
                      {uploadingAvatar
                        ? "Uploading…"
                        : profile?.name || "Your account"}
                    </h2>
                  </div>
                </div>

                <div
                  style={{
                    position: "relative",
                    display: "flex",
                    flexDirection: "column",
                    gap: 14,
                  }}
                >
                  {profile?.location && (
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "flex-start",
                        gap: 7,
                        fontSize: fontSize.base,
                        color: "rgba(255,255,255,0.85)",
                      }}
                    >
                      <span style={{ flexShrink: 0, marginTop: 2 }}>
                        <Icon name="location" size={15} />
                      </span>
                      {profile.location}
                    </span>
                  )}
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    {!editing && (
                      <button
                        type="button"
                        onClick={() => {
                          setTab("profile");
                          startEdit();
                        }}
                        className="pr-btn"
                        style={{
                          height: 44,
                          padding: "0 20px",
                          borderRadius: radius.full,
                          background: colors.white,
                          color: colors.primary,
                          fontSize: fontSize.sm,
                          fontWeight: 600,
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 7,
                        }}
                      >
                        <Icon name="edit" size={15} /> Edit profile
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        goToTab(tab === "help" ? "profile" : "help")
                      }
                      aria-pressed={tab === "help"}
                      className="pr-btn"
                      style={{
                        height: 44,
                        padding: "0 20px",
                        borderRadius: radius.full,
                        background:
                          tab === "help"
                            ? "rgba(255,255,255,0.22)"
                            : "rgba(255,255,255,0.1)",
                        color: colors.white,
                        border: "1px solid rgba(255,255,255,0.25)",
                        fontSize: fontSize.sm,
                        fontWeight: 600,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 7,
                      }}
                    >
                      <Icon name="shield" size={15} /> Help
                    </button>
                  </div>
                </div>
              </section>

              <ContactTile
                label="Email"
                value={profile?.email || "—"}
                onChange={() => setContactModal("email")}
                delay={60}
              />
              <ContactTile
                label="Contact"
                value={profile?.mobile || "—"}
                onChange={() => setContactModal("phone")}
                delay={120}
              />

              {/* map tile */}
              <section
                className="pr-tile pr-in pr-sp2"
                style={{
                  animationDelay: "180ms",
                  borderRadius: 24,
                  border: `1px solid ${colors.line}`,
                  overflow: "hidden",
                  position: "relative",
                  minHeight: 200,
                  background: colors.card,
                }}
              >
                {profile?.location && hasRealMapLocation && mapLatLng ? (
                  <LocationMapView {...mapLatLng} address={profile.location} />
                ) : (
                  <div
                    style={{
                      height: "100%",
                      minHeight: 200,
                      padding: 20,
                      boxSizing: "border-box",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      gap: 12,
                    }}
                  >
                    <TileLabel>Location</TileLabel>
                    <b
                      style={{
                        fontSize: fontSize.md,
                        color: colors.ink,
                        wordBreak: "break-word",
                      }}
                    >
                      {profile?.location || "—"}
                    </b>
                    <span style={{ fontSize: fontSize.xs, color: colors.muted }}>
                      Set your location with Edit profile to see it on the
                      map.
                    </span>
                  </div>
                )}
              </section>

              <ShortcutTile
                icon="briefcase"
                label="My Project"
                sub="Home projects with your professionals"
                tint="#E9ECF2"
                ink={colors.primary}
                delay={240}
                onClick={() => router.push("/projects")}
              />
              <ShortcutTile
                icon="house"
                label="My Property"
                sub="Manage the listings you've posted"
                tint="#DDF1F3"
                ink="#0B5F6A"
                delay={300}
                onClick={() => router.push("/property/my")}
              />
              <ShortcutTile
                icon="mail"
                label="Enquiries"
                sub="Enquiries sent & their responses"
                tint="#E3EEFB"
                ink="#1F4F8A"
                delay={360}
                onClick={() => router.push("/enquiries")}
              />
              <ShortcutTile
                icon="heart"
                label="Favorites"
                sub="Saved properties, pros & blogs"
                tint="#FBE6EC"
                ink="#8E1D3C"
                delay={420}
                onClick={() => router.push("/favorites")}
              />
              {/* Refer & earn (user side) — temporarily disabled.
              <ShortcutTile icon="user" label="Invite a Friend" … onClick={() => goToTab("invite")} /> */}

              {hasProfessionalRole ? (
                <div
                  className="pr-pro-card pr-in pr-sp2"
                  style={{
                    animationDelay: "480ms",
                    background: `linear-gradient(150deg, ${colors.primaryDeep}, ${colors.primary})`,
                    borderRadius: 24,
                    padding: 22,
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "center",
                    gap: 12,
                    overflow: "hidden",
                  }}
                >
                  <span className="pdash-sheen" aria-hidden="true" />
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      position: "relative",
                    }}
                  >
                    <span style={{ position: "relative", flexShrink: 0 }}>
                      <span
                        className="pr-pro-badge-icon"
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 14,
                          background: "rgba(255,255,255,0.16)",
                          display: "grid",
                          placeItems: "center",
                        }}
                      >
                        <Icon name="hardhat" size={19} color={colors.white} />
                      </span>
                      <span className="pr-pro-sparkle" aria-hidden="true">
                        <Icon name="sparkle" size={11} color="#F5A623" />
                      </span>
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <b
                        style={{
                          fontSize: fontSize.md,
                          display: "block",
                          color: colors.white,
                        }}
                      >
                        You&apos;re also a professional
                      </b>
                      <span
                        style={{
                          fontSize: fontSize.xs,
                          color: "rgba(255,255,255,0.75)",
                        }}
                      >
                        Switch to manage enquiries and projects.
                      </span>
                    </div>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        fontSize: 10,
                        fontWeight: 700,
                        color: "rgba(255,255,255,0.9)",
                        background: "rgba(255,255,255,0.14)",
                        padding: "4px 9px",
                        borderRadius: radius.full,
                        flexShrink: 0,
                      }}
                    >
                      <span className="pdash-pulse-dot" /> Live
                    </span>
                  </div>
                  {roleError && (
                    <p
                      style={{
                        color: "#FFD3CC",
                        fontSize: fontSize.xs,
                        margin: 0,
                        position: "relative",
                      }}
                    >
                      {roleError}
                    </p>
                  )}
                  <button
                    onClick={switchRole}
                    disabled={switchingRole}
                    className={`pr-switch-btn pr-switch-btn-light${switchingRole ? " pr-switch-loading" : ""}`}
                    style={{
                      height: 44,
                      borderRadius: radius.md,
                      background: colors.white,
                      border: `1px solid ${colors.white}`,
                      color: colors.primary,
                      fontSize: fontSize.sm,
                      fontWeight: 700,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                      position: "relative",
                    }}
                  >
                    {switchingRole ? "Switching…" : "Switch to Professional"}
                    <span className="pr-switch-arrow">
                      <Icon name="arrow" size={13} color={colors.primary} />
                    </span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowBecomeProfessional(true)}
                  className="pr-tile pr-in pr-sp2"
                  style={{
                    animationDelay: "480ms",
                    textAlign: "left",
                    background: "#FFF4E0",
                    border: "1px solid #F3D9A8",
                    borderRadius: 24,
                    padding: 24,
                    display: "flex",
                    alignItems: "center",
                    gap: 16,
                    color: colors.ink,
                  }}
                >
                  <span
                    className="pr-pro-badge-icon"
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: 16,
                      background: colors.gold,
                      color: colors.ink,
                      display: "grid",
                      placeItems: "center",
                      flexShrink: 0,
                    }}
                  >
                    <Icon name="hardhat" size={22} />
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <b
                      style={{
                        display: "block",
                        fontSize: fontSize.lg - 1,
                      }}
                    >
                      Become a Professional
                    </b>
                    <span style={{ fontSize: fontSize.sm, color: "#6B4A10" }}>
                      List your trade and start getting enquiries.
                    </span>
                  </span>
                  <span className="pr-tile-arrow">
                    <Icon name="arrow" size={18} />
                  </span>
                </button>
              )}

              <section
                className="pr-tile pr-in pr-sp2"
                style={{
                  animationDelay: "540ms",
                  background: colors.card,
                  border: `1px solid ${colors.line}`,
                  borderRadius: 24,
                  padding: 24,
                  display: "flex",
                  alignItems: "center",
                  gap: 16,
                  flexWrap: "wrap",
                }}
              >
                <span
                  className="pr-app-icon"
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 14,
                    background: colors.primarySoft,
                    color: colors.primary,
                    display: "grid",
                    placeItems: "center",
                    flexShrink: 0,
                  }}
                >
                  <Icon name="smartphone" size={19} />
                </span>
                <div style={{ flex: "1 1 160px" }}>
                  <b style={{ fontSize: fontSize.md, display: "block" }}>
                    Get the HomeDot app
                  </b>
                  <span style={{ fontSize: fontSize.sm, color: colors.muted }}>
                    Track projects &amp; chat on the go.
                  </span>
                </div>
                <StoreButtons size="sm" />
              </section>
            </div>
          </>
        )}
      </section>

      <SiteFooter />

      {toast && (
        <div
          className="pr-toast"
          role="status"
          style={{
            position: "fixed",
            bottom: 24,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 1100,
            // left: 50% alone caps the width at half the screen, which wrapped
            // short messages onto two lines on phones.
            width: "max-content",
            maxWidth: "calc(100vw - 32px)",
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            background: toast.tone === "success" ? "#0B3B2E" : colors.ink,
            color: colors.white,
            padding: "12px 20px",
            borderRadius: radius.full,
            fontSize: fontSize.sm,
            fontWeight: 600,
            boxShadow: "0 20px 40px -14px rgba(0,0,0,0.35)",
          }}
        >
          <span
            className="toast-badge-pop"
            style={{
              width: 20,
              height: 20,
              borderRadius: "50%",
              background: toast.tone === "success" ? "#22C55E" : "#F87171",
              display: "grid",
              placeItems: "center",
              flexShrink: 0,
            }}
          >
            <Icon
              name={toast.tone === "success" ? "check" : "close"}
              size={11}
              color="#0B1F17"
            />
          </span>
          {toast.text}
        </div>
      )}
    </div>
  );
}

function TileLabel({ children }: { children: React.ReactNode }) {
  return (
    <span
      style={{
        fontSize: fontSize.xs,
        fontWeight: 700,
        color: colors.muted,
        textTransform: "uppercase",
        letterSpacing: 0.6,
      }}
    >
      {children}
    </span>
  );
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <span
      style={{
        fontSize: fontSize.xs,
        fontWeight: 700,
        color: colors.muted,
        textTransform: "uppercase",
        letterSpacing: 0.5,
      }}
    >
      {children}
    </span>
  );
}

function ContactTile({
  label,
  value,
  onChange,
  delay,
}: {
  label: string;
  value: string;
  onChange: () => void;
  delay: number;
}) {
  return (
    <section
      className="pr-tile pr-in"
      style={{
        animationDelay: `${delay}ms`,
        background: colors.card,
        border: `1px solid ${colors.line}`,
        borderRadius: 24,
        padding: 20,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        gap: 12,
        minWidth: 0,
      }}
    >
      <TileLabel>{label}</TileLabel>
      <b
        style={{
          fontSize: fontSize.md - 1,
          color: colors.ink,
          wordBreak: "break-word",
        }}
      >
        {value}
      </b>
      <button
        type="button"
        onClick={onChange}
        className="pr-change-btn"
        style={{
          alignSelf: "flex-start",
          height: 34,
          padding: "0 14px",
          borderRadius: radius.full,
          background: colors.primarySoft,
          color: colors.primary,
          fontSize: fontSize.xs,
          fontWeight: 700,
        }}
      >
        Change
      </button>
    </section>
  );
}

function ShortcutTile({
  icon,
  label,
  sub,
  tint,
  ink,
  delay,
  onClick,
}: {
  icon: IconName;
  label: string;
  sub: string;
  tint: string;
  ink: string;
  delay: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="pr-tile pr-in"
      style={{
        animationDelay: `${delay}ms`,
        background: colors.card,
        border: `1px solid ${colors.line}`,
        borderRadius: 24,
        padding: 20,
        textAlign: "left",
        color: colors.ink,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        gap: 16,
        minHeight: 150,
      }}
    >
      <span
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          width: "100%",
        }}
      >
        <span
          className="pr-tile-icon"
          style={{
            width: 44,
            height: 44,
            borderRadius: 14,
            background: tint,
            color: ink,
            display: "grid",
            placeItems: "center",
          }}
        >
          <Icon name={icon} size={19} />
        </span>
        <span className="pr-tile-arrow pr-tile-arrow-diag" style={{ color: colors.muted }}>
          <Icon name="arrow" size={15} />
        </span>
      </span>
      <span>
        <b style={{ display: "block", fontSize: fontSize.md }}>{label}</b>
        <span style={{ fontSize: fontSize.xs, color: colors.muted }}>{sub}</span>
      </span>
    </button>
  );
}

function LocationMapView({
  lat,
  lng,
  address,
}: {
  lat: number;
  lng: number;
  address: string;
}) {
  const mapDivRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadGoogleMapsScript()
      .then((google) => {
        if (cancelled || !mapDivRef.current) return;
        const map = new google.maps.Map(mapDivRef.current, {
          center: { lat, lng },
          zoom: 14,
          disableDefaultUI: true,
          gestureHandling: "none",
          keyboardShortcuts: false,
        });
        new google.maps.Marker({ position: { lat, lng }, map });
      })
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, [lat, lng]);

  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <div
        ref={mapDivRef}
        style={{ width: "100%", height: "100%", background: colors.bg }}
      />
      <div
        style={{
          position: "absolute",
          left: 14,
          bottom: 14,
          right: 14,
          display: "flex",
          alignItems: "center",
          gap: 8,
          background: colors.card,
          padding: "10px 14px",
          borderRadius: 12,
          boxShadow: shadow.md,
          fontSize: fontSize.sm - 0.5,
          fontWeight: 500,
          color: colors.ink2,
        }}
      >
        <Icon name="location" size={15} color={colors.primary} />
        <span
          style={{
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {address}
        </span>
      </div>
    </div>
  );
}

// Stable comparison key for the edit form — trims the name and rounds
// coordinates so float noise or stray whitespace don't count as an edit.
function profileFormKey(name: string, loc: LocationValue | null): string {
  return JSON.stringify([
    name.trim(),
    loc ? [loc.address, loc.lat.toFixed(6), loc.lng.toFixed(6)] : null,
  ]);
}
