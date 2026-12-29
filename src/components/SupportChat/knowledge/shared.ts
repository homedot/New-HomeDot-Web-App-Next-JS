import type { Topic } from "../types";

// Same number and inbox as HelpPanel, ContactModal and the footer.
export const SUPPORT_PHONE = "7012303017";
export const SUPPORT_PHONE_DISPLAY = "+91 70123 03017";
export const SUPPORT_EMAIL = "mail@homedotapp.com";
export const SUPPORT_WHATSAPP = `https://wa.me/91${SUPPORT_PHONE}`;

/** Answers that are the same for homeowners and professionals. */
export const SHARED_TOPICS: Topic[] = [
  {
    id: "contact",
    title: "Talk to our team",
    asks: ["contact support", "phone number of homedot", "your phone number", "customer care number", "call homedot team", "talk to a real person", "speak to human agent", "email address of support", "whatsapp number", "office address", "connect me to an executive", "contact email"],
    answer: ["Of course. Here's how to reach our team directly. They usually reply within 24 hours on business days."],
    action: "contact",
  },
  {
    id: "complaint",
    title: "Raise a complaint",
    asks: ["raise a complaint", "complaint against professional", "report a user", "report a fake listing", "bad experience", "worst service", "not happy with service", "I was cheated", "report fraud"],
    answer: [
      "I'm sorry to hear that. Let's get it to the right people.",
      "Please email the details to **mail@homedotapp.com** with names, dates and any screenshots. Complaints are acknowledged within 24 hours, and you'll be kept updated. If it's urgent, please call.",
    ],
    action: "contact",
  },
  {
    id: "otp",
    title: "OTP not arriving",
    asks: ["otp not received", "not getting otp", "otp not coming", "resend otp", "otp expired", "wrong otp", "invalid otp", "verification code not received"],
    answer: ["That's frustrating, but it's usually quick to fix:"],
    steps: [
      "Check the number or email you typed, including the country code",
      "Wait for the timer (2 minutes), then tap Resend",
      "Look in spam if you're using email",
      "Try the other option: switch between phone and email on the login screen",
    ],
    chips: [{ label: "Still not working", send: "contact support" }],
    about: "otp login",
  },
  {
    id: "password",
    asks: ["forgot password", "reset password", "change password", "what is my password"],
    answer: ["There's no password to remember on HomeDot. You log in with a **one-time code** sent to your phone or email, so just enter either one and we'll send you a fresh code."],
  },
  {
    id: "delete-account",
    title: "Delete my account",
    asks: ["delete my account", "remove my account permanently", "deactivate account", "delete my data", "close my account"],
    answer: ["You can have your account and data deleted at any time. Email **mail@homedotapp.com** from your registered address asking for deletion, and everything is fully erased within 90 days."],
    chips: [{ label: "Privacy policy", href: "/privacy", icon: "shield" }],
  },
  {
    id: "privacy",
    title: "Privacy and my data",
    asks: ["privacy policy", "is my data safe", "how do you use my personal information", "data privacy", "who can see my phone number"],
    answer: ["Your details are used to run your account and connect you with people you choose to deal with. The Privacy Policy sets out exactly what's collected and why, and you can ask for your data to be deleted at any time."],
    chips: [{ label: "Privacy policy", href: "/privacy", icon: "shield" }],
  },
  {
    id: "terms",
    asks: ["terms and conditions", "terms of use", "legal terms", "age limit to use homedot", "rules"],
    answer: ["You can read the full Terms & Conditions here. The short version: you need to be 18 or older, keep your details accurate, and only post content that's yours."],
    chips: [{ label: "Read the terms", href: "/termsandconditions", icon: "book" }],
  },
  {
    id: "app",
    title: "Get the mobile app",
    asks: ["download mobile app", "is there an android app", "iphone app link", "app store link", "play store link", "install app"],
    answer: ["Yes, HomeDot is on both Android and iPhone, and your account works the same on each."],
    chips: [
      { label: "Google Play", href: "https://play.google.com/store/apps/details?id=com.demands.homedot", icon: "smartphone" },
      { label: "App Store", href: "https://apps.apple.com/in/app/home-dot-design-build-maintain/id6472264263", icon: "smartphone" },
    ],
  },
  {
    id: "careers",
    title: "Jobs at HomeDot",
    asks: ["job at homedot", "vacancy in homedot", "apply for a job", "send my cv", "career at homedot", "internship"],
    answer: ["Lovely that you'd like to join us! Our Careers page shows what's open right now, and you can send your CV by email or WhatsApp even if nothing matches."],
    chips: [{ label: "See careers", href: "/careers", icon: "briefcase" }],
  },
  {
    id: "social",
    asks: ["instagram page", "facebook page", "youtube channel", "social media links", "linkedin page"],
    answer: ["Come say hello! You'll find us here:"],
    chips: [
      { label: "Instagram", href: "https://www.instagram.com/homedotapp/", icon: "instagram" },
      { label: "Facebook", href: "https://www.facebook.com/homedotapps/", icon: "facebook" },
      { label: "YouTube", href: "https://www.youtube.com/@Hometechmalayalam", icon: "youtube" },
    ],
  },
  {
    id: "technical",
    title: "Something isn't working",
    asks: ["app not working", "page not loading", "website problem", "website is slow", "getting an error", "something went wrong", "button not working", "app crash", "technical problem"],
    answer: ["Sorry about that. These fix most hiccups:"],
    steps: ["Refresh the page", "Check your internet connection", "Log out and back in", "Try another browser, or the mobile app"],
    chips: [{ label: "It's still broken", send: "contact support" }],
  },
  {
    id: "photo-upload",
    title: "Photos won't upload",
    asks: ["photo not uploading", "photo upload failed", "image upload problem", "photo size limit", "cannot upload photo"],
    answer: ["Photo trouble is usually about size or format. Use normal image files (JPG or PNG) of **up to 10 MB each**, and if one shows an error, remove it and add it again on a steady connection."],
  },
  {
    id: "notifications",
    title: "My notifications",
    asks: ["my notifications", "show notifications", "where are my notification", "notification not coming", "see alerts", "bell icon", "any updates for me", "what is new for me"],
    action: "notifications",
  },
];
