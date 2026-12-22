/**
 * Hindi for the messages the API sends back. The API speaks English; the site
 * translates the ones it knows and shows anything else as it came.
 */
import type { Lang } from "./core";

const exact: Record<string, string> = {
  "Accounts are not set up on this server yet.": "इस सर्वर पर अभी खाते चालू नहीं हैं।",
  "Alert not found": "अलर्ट नहीं मिला",
  "An account with this email already exists. Log in instead.": "इस ईमेल से पहले ही खाता बना है। लॉग इन करें।",
  "Disease detection is not set up on this server yet.": "इस सर्वर पर अभी रोग जाँच चालू नहीं है।",
  "If an account exists for that email, a reset link is on its way.": "अगर इस ईमेल से खाता है, तो रीसेट लिंक भेजा जा रहा है।",
  "Listing not found": "यह विज्ञापन नहीं मिला",
  "No photo": "फोटो नहीं है",
  "Not found": "नहीं मिला",
  "Not logged in.": "आप लॉग इन नहीं हैं।",
  "Place search isn't working right now. Please try again.": "जगह खोज अभी काम नहीं कर रही। कृपया फिर कोशिश करें।",
  "Please attach a photo of the crop.": "कृपया फसल की फोटो लगाएँ।",
  "Price alerts are not set up on this server yet.": "इस सर्वर पर अभी भाव अलर्ट चालू नहीं हैं।",
  "Scan not found": "जाँच नहीं मिली",
  "Something went wrong": "कुछ गड़बड़ हो गई",
  "The marketplace is not set up on this server yet.": "इस सर्वर पर अभी बाज़ार चालू नहीं है।",
  "The weather service isn't answering. Please try again in a few minutes.": "मौसम सेवा जवाब नहीं दे रही। कुछ मिनट बाद फिर कोशिश करें।",
  "This reset link has expired or was already used. Request a new one.": "यह रीसेट लिंक पुराना हो गया है या पहले इस्तेमाल हो चुका है। नया लिंक मँगाएँ।",
  "Too many changes at once. Please wait a minute.": "एक साथ बहुत सारे बदलाव। कृपया एक मिनट रुकें।",
  "Too many requests, please slow down.": "बहुत सारी रिक्वेस्ट, कृपया थोड़ा रुकें।",
  "Too many scans at once. Please wait a minute.": "एक साथ बहुत सारी जाँचें। कृपया एक मिनट रुकें।",
  "Too many wrong passwords. This account is locked for 15 minutes.": "बहुत बार ग़लत पासवर्ड। यह खाता 15 मिनट के लिए बंद है।",
  "Too many sign-ups from this network. Try again later.": "इस नेटवर्क से बहुत सारे खाते बने। बाद में कोशिश करें।",
  "Too many login attempts. Try again in a few minutes.": "बहुत बार लॉग इन की कोशिश। कुछ मिनट बाद फिर करें।",
  "Too many reset requests. Try again later.": "बहुत बार रीसेट माँगा गया। बाद में कोशिश करें।",
  "Too many attempts. Try again in a few minutes.": "बहुत सारी कोशिशें। कुछ मिनट बाद फिर करें।",
  "Weather isn't set up on this server.": "इस सर्वर पर मौसम चालू नहीं है।",
  "Wrong email or password.": "ईमेल या पासवर्ड ग़लत है।",
  "Your account has no email address to send alerts to.": "आपके खाते में अलर्ट भेजने के लिए ईमेल नहीं है।",
  "Your session has ended. Please log in again.": "आपका सेशन ख़त्म हो गया। कृपया फिर लॉग इन करें।",
  "Enter a valid email address": "सही ईमेल पता डालें",
  "Use at least 8 characters": "कम से कम 8 अक्षर रखें",
  "Use at most 72 characters": "ज़्यादा से ज़्यादा 72 अक्षर रखें",
  "Enter your name": "अपना नाम डालें",
  "Enter your password": "अपना पासवर्ड डालें",
  "Choose a crop": "फसल चुनें",
  "Type at least 2 letters": "कम से कम 2 अक्षर लिखें",
  "Enter the crop": "फसल लिखें",
  "Choose a state": "राज्य चुनें",
  "Enter your district": "अपना ज़िला लिखें",
  "Please log in to sell on the marketplace.": "बाज़ार में बेचने के लिए लॉग इन करें।",
  "Please log in to manage price alerts.": "भाव अलर्ट के लिए लॉग इन करें।",
  "Please log in to continue.": "आगे बढ़ने के लिए लॉग इन करें।",
  "Please log in to use disease detection.": "रोग जाँच के लिए लॉग इन करें।",
  "The AI service is busy. Please try again in a minute.": "AI सेवा अभी व्यस्त है। एक मिनट बाद फिर कोशिश करें।",
};

const patterns: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^You can keep up to (\d+) alerts\. Delete one to add another\.$/, (m) => `आप ज़्यादा से ज़्यादा ${m[1]} अलर्ट रख सकते हैं। नया जोड़ने के लिए एक हटाएँ।`],
  [/^You have used all (\d+) scans for today\. Please try again tomorrow\.$/, (m) => `आपने आज की सभी ${m[1]} जाँचें कर लीं। कृपया कल फिर कोशिश करें।`],
  [/^You can post up to (\d+) listings a day\. Please try again tomorrow\.$/, (m) => `आप एक दिन में ${m[1]} विज्ञापन डाल सकते हैं। कृपया कल फिर कोशिश करें।`],
  [/^You can have up to (\d+) listings for sale\. Mark some as sold first\.$/, (m) => `आपके ${m[1]} से ज़्यादा विज्ञापन बिक्री पर नहीं हो सकते। पहले कुछ को "बिक गया" करें।`],
  [/^The AI service is busy or out of free quota right now/, () => "AI सेवा अभी व्यस्त है। कुछ मिनट बाद फिर कोशिश करें।"],
  [/^The AI service returned an error(.*)$/, (m) => `AI सेवा से गड़बड़ी आई${m[1]}`],
  [/^Request failed \((\d+)\)$/, (m) => `रिक्वेस्ट नहीं हो पाई (${m[1]})`],
];

/** The message to show for an error, in the site language. */
export function errorMessage(error: unknown, lang: Lang, fallback: { generic: string; network: string }): string {
  const message = error instanceof Error ? error.message : "";
  // fetch() rejects with a TypeError when the network is down.
  if (error instanceof TypeError || message === "Failed to fetch" || message === "Load failed") return fallback.network;
  if (!message) return fallback.generic;
  if (lang === "en") return message;
  if (exact[message]) return exact[message];
  for (const [pattern, render] of patterns) {
    const match = message.match(pattern);
    if (match) return render(match);
  }
  return message;
}
