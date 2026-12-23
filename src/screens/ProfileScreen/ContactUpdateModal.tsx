"use client";

import { useEffect, useRef, useState } from "react";
import { colors } from "@/constants/colors";
import { spacing, radius, fontSize } from "@/utils/size";
import Icon from "@/components/Icon";
import CountryCodeSelect from "@/components/LoginModal/CountryCodeSelect";
import { digitLimitFor } from "@/components/LoginModal/shared";
import EmailField, { type EmailFieldHandle } from "@/components/EmailField";
import ProfileService, { type ContactSide } from "@/services/ProfileService";

type Mode = "phone" | "email";

// Profile records may store the code as "91" — CountryCodeSelect and
// digitLimitFor key on "+91", and mobile always sends the "+" form.
// The backend sometimes returns countryCode as a number (91), not a string.
function normalizeDialCode(code?: string | number | null): string {
  const c = code == null ? "" : String(code).trim();
  if (!c) return "+91";
  return c.startsWith("+") ? c : `+${c}`;
}

/** Change-phone / change-email OTP flow, mirroring homedot-mobile-app's
 * EditProfile (userlNumberUpdateOtpSent/userNumberUpdateOtpVerify and their
 * email equivalents) and reusing LoginModal's own OTP-step visuals so it
 * feels like the same product, not a bolted-on flow. */
export default function ContactUpdateModal({
  mode,
  side = "user",
  currentCountryCode,
  onClose,
  onSuccess,
}: {
  mode: Mode;
  side?: ContactSide;
  currentCountryCode?: string | number;
  onClose: () => void;
  onSuccess: (value: string, countryCode?: string) => void;
}) {
  const [step, setStep] = useState<"enter" | "otp">("enter");
  const [cc, setCc] = useState(normalizeDialCode(currentCountryCode));
  const [value, setValue] = useState("");
  const [otp, setOtp] = useState<string[]>(["", "", "", "", "", ""]);
  const [secs, setSecs] = useState(0);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const otpRefs = useRef<(HTMLInputElement | null)[]>([]);
  const emailFieldRef = useRef<EmailFieldHandle>(null);

  useEffect(() => {
    if (step !== "otp") return;
    const id = setInterval(() => setSecs((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, [step]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const digitLimit = digitLimitFor(cc);
  const digits = value.replace(/\D/g, "");
  const valid =
    mode === "phone"
      ? digits.length === digitLimit
      : /\S+@\S+\.\S+/.test(value);
  const otpFull = otp.every((d) => d !== "");

  // A code typed for an earlier send must never carry over: cleared on every
  // send/resend and when going back to change the email or number.
  const clearOtp = () => setOtp(["", "", "", "", "", ""]);

  const doShake = () => {
    setShake(true);
    setTimeout(() => setShake(false), 500);
  };

  const requestOtp = () =>
    mode === "phone"
      ? ProfileService.sendPhoneUpdateOtp(digits, cc, side)
      : ProfileService.sendEmailUpdateOtp(value.trim(), side);

  const sendOtp = async () => {
    if (!valid) return doShake();
    setSending(true);
    setError(null);

    if (mode === "email") {
      const emailOk = await emailFieldRef.current?.validate();
      if (!emailOk) {
        setSending(false);
        setError("Please enter a valid, deliverable email address.");
        return doShake();
      }
    }

    const res = await requestOtp();
    setSending(false);
    // Mobile's sendOTP/resendOTP only check the HTTP status here — the send
    // response body doesn't carry `status: true` (only verify does), so
    // requiring it made every send look like a failure.
    if (!res.success) {
      setError(
        res.data?.message ||
          res.message ||
          "Couldn't send the OTP. Please try again.",
      );
      return doShake();
    }
    clearOtp();
    setSecs(120);
    setStep("otp");
    setTimeout(() => otpRefs.current[0]?.focus(), 300);
  };

  const resendOtp = async () => {
    setError(null);
    const res = await requestOtp();
    if (!res.success) {
      setError(
        res.data?.message ||
          res.message ||
          "Couldn't resend the OTP. Please try again.",
      );
      return;
    }
    clearOtp();
    setSecs(120);
    otpRefs.current[0]?.focus();
  };

  // Spreads a whole code across the boxes from box `start` on, then focuses
  // the box after the last digit (or the last box once all six are filled).
  const fillOtpFrom = (start: number, digitsIn: string) => {
    const d = digitsIn.slice(0, 6 - start).split("");
    setOtp((o) => {
      const next = [...o];
      d.forEach((x, k) => (next[start + k] = x));
      return next;
    });
    otpRefs.current[Math.min(start + d.length, 5)]?.focus();
  };

  // Pasting the code (or a whole message containing it) fills every box —
  // each input is maxLength 1, so the browser alone kept a single digit.
  // A full 6-digit code always starts at the first box.
  const onOtpPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const d = (e.clipboardData.getData("text") || "").replace(/\D/g, "");
    if (!d) return;
    e.preventDefault();
    if (d.length >= 6) {
      setOtp(["", "", "", "", "", ""]);
      fillOtpFrom(0, d);
      return;
    }
    const at = otpRefs.current.findIndex((el) => el === e.target);
    fillOtpFrom(at < 0 ? 0 : at, d);
  };

  const setDigit = (i: number, raw: string) => {
    const all = raw.replace(/\D/g, "");
    // Several digits at once without a paste event: SMS one-time-code
    // autofill or a mobile keyboard's suggestion. Spread them like a paste.
    if (all.length > 1 && raw.length > 2) {
      fillOtpFrom(all.length >= 6 ? 0 : i, all);
      return;
    }
    const v = all.slice(-1);
    setOtp((o) => {
      const next = [...o];
      next[i] = v;
      return next;
    });
    if (v && i < 5) otpRefs.current[i + 1]?.focus();
  };

  const onOtpKey = (i: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !otp[i] && i > 0)
      otpRefs.current[i - 1]?.focus();
  };

  const verify = async () => {
    if (!otpFull) return doShake();
    setVerifying(true);
    setError(null);
    const res =
      mode === "phone"
        ? await ProfileService.verifyPhoneUpdateOtp(digits, otp.join(""), cc, side)
        : await ProfileService.verifyEmailUpdateOtp(value.trim(), otp.join(""), side);
    setVerifying(false);
    if (!res.success || !res.data?.status) {
      setError(
        res.data?.message || res.message || "Invalid code. Please try again.",
      );
      return doShake();
    }
    onSuccess(
      mode === "phone" ? digits : value.trim(),
      mode === "phone" ? cc : undefined,
    );
  };

  return (
    <div
      className="login-overlay"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000,
        background: colors.overlay,
        backdropFilter: "blur(7px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: "relative",
          width: "min(420px, 100%)",
          background: colors.card,
          borderRadius: 24,
          boxShadow: "0 40px 90px -30px rgba(10,20,34,0.6)",
          padding: "34px 32px",
        }}
      >
        <button
          onClick={onClose}
          aria-label="Close"
          style={{
            position: "absolute",
            right: 16,
            top: 16,
            width: 36,
            height: 36,
            borderRadius: "50%",
            background: "rgba(16,28,48,0.06)",
            color: colors.ink,
            display: "grid",
            placeItems: "center",
          }}
        >
          <Icon name="close" size={18} />
        </button>

        {step === "enter" ? (
          <div className="login-step">
            <span
              style={{
                width: 52,
                height: 52,
                borderRadius: 15,
                background: colors.primarySoft,
                color: colors.primary,
                display: "grid",
                placeItems: "center",
                marginBottom: spacing.lg,
              }}
            >
              <Icon name={mode === "phone" ? "phone" : "mail"} size={22} />
            </span>
            <h2
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 22,
                letterSpacing: "-0.02em",
                marginBottom: spacing.sm,
              }}
            >
              {mode === "phone"
                ? "Update phone number"
                : "Update email address"}
            </h2>
            <p
              style={{
                color: colors.muted,
                fontSize: fontSize.sm,
                lineHeight: 1.5,
                marginBottom: spacing.lg,
              }}
            >
              {mode === "phone"
                ? "We'll text a one-time code to confirm your new number."
                : "We'll email a one-time code to confirm your new address."}
            </p>
            {mode === "phone" ? (
              <div
                className={shake ? "login-shake" : undefined}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 9,
                  height: 54,
                  border: `1.5px solid ${colors.line}`,
                  borderRadius: radius.md,
                  padding: "0 16px",
                  marginBottom: spacing.md,
                }}
              >
                <CountryCodeSelect value={cc} onChange={setCc} />
                <input
                  type="tel"
                  inputMode="numeric"
                  placeholder="Enter your mobile number"
                  value={value}
                  onChange={(e) =>
                    setValue(
                      e.target.value.replace(/\D/g, "").slice(0, digitLimit),
                    )
                  }
                  onKeyDown={(e) => e.key === "Enter" && sendOtp()}
                  autoFocus
                  style={{
                    border: "none",
                    outline: "none",
                    background: "none",
                    width: "100%",
                    fontSize: fontSize.md - 0.5,
                    color: colors.ink,
                  }}
                />
              </div>
            ) : (
              <div
                className={shake ? "login-shake" : undefined}
                style={{ marginBottom: spacing.md }}
              >
                <EmailField
                  ref={emailFieldRef}
                  value={value}
                  onChange={setValue}
                  autoFocus
                  onKeyDown={(e) => e.key === "Enter" && sendOtp()}
                  wrapStyle={{
                    display: "flex",
                    alignItems: "center",
                    gap: 9,
                    height: 54,
                    border: `1.5px solid ${colors.line}`,
                    borderRadius: radius.md,
                    padding: "0 16px",
                  }}
                  inputStyle={{
                    border: "none",
                    outline: "none",
                    background: "none",
                    width: "100%",
                    fontSize: fontSize.md - 0.5,
                    color: colors.ink,
                  }}
                />
              </div>
            )}
            {error && (
              <p
                style={{
                  color: "#C0392B",
                  fontSize: fontSize.sm,
                  marginBottom: spacing.md,
                }}
              >
                {error}
              </p>
            )}
            <button
              onClick={sendOtp}
              disabled={sending}
              className={`login-cta${valid ? " is-ready" : ""}`}
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 9,
                width: "100%",
                height: 52,
                borderRadius: radius.md,
                background: colors.primary,
                color: colors.white,
                fontWeight: 600,
                fontSize: fontSize.md - 1,
                opacity: valid && !sending ? 1 : 0.5,
              }}
            >
              {sending ? "Sending…" : "Send OTP"}
              {!sending && <Icon name="arrow" size={18} color={colors.white} />}
            </button>
          </div>
        ) : (
          <div className="login-step">
            <button
              onClick={() => {
                clearOtp();
                setError(null);
                setStep("enter");
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                fontSize: fontSize.sm + 0.5,
                fontWeight: 600,
                color: colors.muted,
                marginBottom: spacing.lg,
              }}
            >
              <Icon name="arrowLeft" size={17} /> Back
            </button>
            <h2
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 22,
                letterSpacing: "-0.02em",
                marginBottom: spacing.sm,
              }}
            >
              Enter the code
            </h2>
            <p
              style={{
                color: colors.muted,
                fontSize: fontSize.sm,
                lineHeight: 1.5,
                marginBottom: spacing.lg,
              }}
            >
              We sent a 6-digit code to{" "}
              <b style={{ color: colors.ink }}>
                {mode === "phone" ? `${cc} ${digits}` : value}
              </b>
            </p>
            <div
              onPaste={onOtpPaste}
              className={shake ? "login-shake" : undefined}
              style={{ display: "flex", gap: 9, marginBottom: spacing.md }}
            >
              {otp.map((d, i) => (
                <input
                  key={i}
                  ref={(el) => {
                    otpRefs.current[i] = el;
                  }}
                  className="login-otp-box"
                  inputMode="numeric"
                  autoComplete={i === 0 ? "one-time-code" : "off"}
                  aria-label={`OTP digit ${i + 1}`}
                  maxLength={i === 0 ? 6 : 1}
                  value={d}
                  onChange={(e) => setDigit(i, e.target.value)}
                  onKeyDown={(e) => onOtpKey(i, e)}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    height: 52,
                    textAlign: "center",
                    fontSize: 21,
                    fontWeight: 700,
                    color: colors.ink,
                    border: `1.5px solid ${d ? colors.primary : colors.line}`,
                    borderRadius: 12,
                    background: d ? colors.primarySoft : colors.white,
                    outline: "none",
                  }}
                />
              ))}
            </div>
            {error && (
              <p
                style={{
                  color: "#C0392B",
                  fontSize: fontSize.sm,
                  marginBottom: spacing.md,
                }}
              >
                {error}
              </p>
            )}
            <button
              onClick={verify}
              disabled={verifying}
              className={`login-cta${otpFull ? " is-ready" : ""}`}
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 9,
                width: "100%",
                height: 52,
                borderRadius: radius.md,
                background: colors.primary,
                color: colors.white,
                fontWeight: 600,
                fontSize: fontSize.md - 1,
                opacity: otpFull && !verifying ? 1 : 0.5,
              }}
            >
              {verifying ? "Verifying…" : "Verify & update"}
              {!verifying && (
                <Icon name="check" size={18} color={colors.white} />
              )}
            </button>
            <p
              style={{
                fontSize: fontSize.sm,
                color: colors.muted,
                marginTop: spacing.lg,
                textAlign: "center",
              }}
            >
              {secs > 0 ? (
                <>
                  Resend code in{" "}
                  <b style={{ color: colors.ink }}>
                    {Math.floor(secs / 60)}:
                    {String(secs % 60).padStart(2, "0")}
                  </b>
                </>
              ) : (
                <>
                  Didn&apos;t get it?{" "}
                  <a
                    onClick={resendOtp}
                    style={{
                      color: colors.primary,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Resend OTP
                  </a>
                </>
              )}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
