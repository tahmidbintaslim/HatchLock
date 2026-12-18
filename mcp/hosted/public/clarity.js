// Microsoft Clarity, off until CLARITY_ID is set (clarity.microsoft.com > Settings > Overview).
// Before setting it, add Clarity to privacy.html: it sets cookies and records sessions.
const CLARITY_ID = "zuecfdpy4r";
if (CLARITY_ID && location.hostname === "hatchlock.tahmid.space") {
  const load = () => {
    window.clarity ||= (...args) => (window.clarity.q ||= []).push(args);
    const tag = document.createElement("script");
    tag.async = true;
    tag.src = "https://www.clarity.ms/tag/" + CLARITY_ID;
    document.head.append(tag);
  };
  "requestIdleCallback" in window ? requestIdleCallback(load) : addEventListener("load", load);
}
