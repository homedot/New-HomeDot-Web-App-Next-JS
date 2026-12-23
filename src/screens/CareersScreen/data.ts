import type { IconName } from "@/components/Icon";

// Applications go to the same public address the footer's "Contact us" and
// the legal pages use. Change it here if a dedicated careers inbox is added.
export const CAREERS_EMAIL = "mail@homedotapp.com";

// CVs can also be sent on WhatsApp. Digits only, with the country code, as
// wa.me needs; CAREERS_WHATSAPP_DISPLAY is what the page shows.
export const CAREERS_WHATSAPP = "918075486958";
export const CAREERS_WHATSAPP_DISPLAY = "+91 80754 86958";

export interface CareerValue {
  icon: IconName;
  title: string;
  text: string;
}

// "Why work with us" cards. Edit freely: the screen renders whatever is here.
export const CAREER_VALUES: CareerValue[] = [
  {
    icon: "house",
    title: "Work that matters",
    text: "Help homeowners plan, build and look after their homes, and help local professionals grow their business.",
  },
  {
    icon: "key",
    title: "Own what you build",
    text: "Small teams, clear goals and the freedom to take an idea from first sketch to launch.",
  },
  {
    icon: "sparkle",
    title: "Keep learning",
    text: "Work across web, mobile, design and the construction world, and pick up new skills along the way.",
  },
  {
    icon: "chat",
    title: "One team",
    text: "Open conversations, honest feedback and people who are happy to help each other out.",
  },
];

export interface CareerOpening {
  id: string;
  title: string;
  department: string;
  location: string;
  // e.g. "Full-time", "Part-time", "Internship", "Contract"
  type: string;
  summary: string;
}

// Current openings, newest first. Leave the list empty when nothing is open:
// the page then shows a "send us your CV" card instead.
//
// Example entry:
// {
//   id: "frontend-developer",
//   title: "Frontend Developer",
//   department: "Engineering",
//   location: "Kochi, Kerala",
//   type: "Full-time",
//   summary: "Build fast, polished screens for the HomeDot web app with React and Next.js.",
// },
export const CAREER_OPENINGS: CareerOpening[] = [];

export function applySubject(roleTitle?: string): string {
  return roleTitle ? `Application: ${roleTitle}` : "Career application";
}

// The email buttons open Gmail's compose window in a new tab: a mailto:
// link does nothing on computers with no mail app set up. applyHref
// (mailto:) is kept for anywhere a mail-app link is wanted.
export function applyHref(roleTitle?: string): string {
  return `mailto:${CAREERS_EMAIL}?subject=${encodeURIComponent(applySubject(roleTitle))}`;
}

export function gmailHref(roleTitle?: string): string {
  const q = new URLSearchParams({
    view: "cm",
    fs: "1",
    to: CAREERS_EMAIL,
    su: applySubject(roleTitle),
  });
  return `https://mail.google.com/mail/?${q.toString()}`;
}

// Opens a WhatsApp chat with a message already typed. A wa.me link can't
// attach a file, so the applicant attaches their CV in the chat.
export function whatsappHref(roleTitle?: string): string {
  const text = roleTitle
    ? `Hi HomeDot, I'd like to apply for the ${roleTitle} role. I'm attaching my CV.`
    : "Hi HomeDot, I'd like to apply for a job at HomeDot. I'm attaching my CV.";
  return `https://wa.me/${CAREERS_WHATSAPP}?text=${encodeURIComponent(text)}`;
}
