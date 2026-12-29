/** Smiling speech bubble: the chat's button and its face beside messages. The
 * smile is cut out in the colour of whatever it sits on. */
export default function SmileMark({ size = 34 }: { size?: number }) {
  return (
    <svg className="sc-smile" width={size} height={size} viewBox="0 0 36 36" aria-hidden="true">
      <path fill="currentColor" d="M10 5h16a6 6 0 0 1 6 6v18.5a1.5 1.5 0 0 1-2.4 1.2L25 27H10a6 6 0 0 1-6-6V11a6 6 0 0 1 6-6z" />
      <path className="sc-smile-line" d="M11.5 17.5c3.5 4 9.5 4 13 0" fill="none" strokeWidth={2.4} strokeLinecap="round" />
    </svg>
  );
}
