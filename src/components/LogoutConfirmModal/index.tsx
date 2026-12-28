"use client";

import ConfirmModal from "@/components/ConfirmModal";

/** The one Log out confirmation used everywhere (user Profile, the
 * professional sidebar on every pro screen, pro Settings) so the wording
 * and look never drift between screens. */
export default function LogoutConfirmModal({
  loading,
  onClose,
  onConfirm,
}: {
  loading: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <ConfirmModal
      icon="logout"
      title="Log out of HomeDot?"
      message="You'll need to sign in again to see your projects, enquiries and saved items."
      confirmLabel="Log out"
      loadingLabel="Logging out…"
      loading={loading}
      onClose={onClose}
      onConfirm={onConfirm}
    />
  );
}
