import type { ReactNode } from "react";

/** `pro-area` scopes the lighter mobile treatment at the end of globals.css:
 * the professional screens stack enough animated blur layers to make phone
 * GPUs drop some of them for a frame, which shows up as blinking. */
export default function ProfessionalLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <div className="pro-area">{children}</div>;
}
