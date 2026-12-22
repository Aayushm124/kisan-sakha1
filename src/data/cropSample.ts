import photo from "@/assets/sample-tomato-leaf.jpg";
import type { Lang } from "@/i18n/core";
import type { Diagnosis } from "@/lib/diagnosisApi";

/**
 * A finished scan that visitors can read without an account.
 *
 * These are real answers: the photo below was scanned on the live site and the
 * AI's reply was saved here word for word. Don't edit the wording. To replace a
 * sample, scan the photo again and paste the new reply. While a language has no
 * scan, the page shows the other one; with none, it only offers to log in.
 */
const SCANS: Partial<Record<Lang, Diagnosis>> = {
  en: {
    id: "320b4982-98a2-418e-894b-872a659c3bee",
    createdAt: "2026-12-22T18:48:32.826Z",
    cropHint: null,
    language: "en",
    model: "gemini-3.6-flash",
    result: {
      crop: "Tomato",
      status: "diseased",
      summary:
        "Your tomato plant shows early blight fungal infection, marked by target-like spots on the leaves. Remove affected leaves and apply Mancozeb fungicide while avoiding overhead watering.",
      severity: "moderate",
      symptoms: [
        "Dark brown spots with concentric rings forming a target-like pattern",
        "Yellow leaf tissue surrounding the dark spots",
        "Browning and drying of leaf edges",
      ],
      diagnosis: { name: "Early Blight", cause: "fungal", confidence: "high", scientificName: "Alternaria solani" },
      treatment: {
        organic: [
          "Spray neem oil solution (5ml per liter of water) on infected leaves",
          "Apply Trichoderma viride bio-fungicide as a foliar spray",
        ],
        chemical: [
          "Spray Mancozeb 75% WP following the dose on the product label and wear protective gear",
          "Spray Copper Oxychloride 50% WP following the dose on the product label and wear protective gear",
        ],
        immediate: [
          "Pluck and destroy infected leaves away from the field",
          "Avoid splashing water on the leaves when irrigating",
        ],
      },
      prevention: [
        "Rotate tomato crops with non-solanaceous crops like maize or beans",
        "Maintain proper spacing between plants for good airflow",
        "Mulch soil around plant base to stop fungus from splashing up",
      ],
      photoUsable: true,
      seeExpertIf:
        "Contact your local Krishi Vigyan Kendra (KVK) or call the Kisan Call Centre at 1800-180-1551 if the infection spreads quickly across the field.",
      isPlantPhoto: true,
    },
  },
  hi: {
    id: "d83ba58e-1f0f-44f8-add6-944d9b530031",
    createdAt: "2026-12-22T18:50:13.528Z",
    cropHint: null,
    language: "hi",
    model: "gemini-3.6-flash",
    result: {
      crop: "टमाटर",
      status: "diseased",
      summary:
        "यह टमाटर का अगेती झुलसा (अर्ली ब्लाइट) रोग है जो फफूंद के कारण होता है। प्रभावित पत्तियों को तुरंत हटा दें और अनुशंसित फफूंदनाशी का छिड़काव करें।",
      severity: "moderate",
      symptoms: [
        "पत्तियों पर गोल और गहरे भूरे रंग के धब्बे दिख रहे हैं।",
        "धब्बों के अंदर गोल चक्रदार (रिंग जैसे) निशान बने हुए हैं।",
        "पत्ती के किनारे झुलसकर काले और सूखे हो गए हैं।",
      ],
      diagnosis: {
        name: "अगेती झुलसा (अर्ली ब्लाइट)",
        cause: "fungal",
        confidence: "high",
        scientificName: "Alternaria solani",
      },
      treatment: {
        organic: [
          "नीम का तेल 5 मिली प्रति लीटर पानी में मिलाकर 7-10 दिनों के अंतराल पर छिड़काव करें।",
          "ट्राइकोडरमा विरिडी (Trichoderma viride) 5 ग्राम प्रति लीटर पानी में घोलकर छिड़काव करें।",
        ],
        chemical: [
          "मैन्कोज़ेब 75% डब्लूपी (Mancozeb 75% WP) 2 ग्राम प्रति लीटर पानी में मिलाकर छिड़कें। उत्पाद लेबल पर दी गई खुराक का पालन करें और सुरक्षा उपकरण पहनें।",
          "कॉपर ऑक्सीक्लोराइड 50% डब्लूपी (Copper Oxychloride 50% WP) 2.5 ग्राम प्रति लीटर पानी में घोलकर छिड़कें। उत्पाद लेबल पर दी गई खुराक का पालन करें और सुरक्षा उपकरण पहनें।",
        ],
        immediate: [
          "संक्रमित और सूखी पत्तियों को तोड़कर खेत से दूर गाड़ दें या जला दें।",
          "पौधों के ऊपर से पानी देने के बजाय जड़ों के पास पानी दें ताकि पत्तियां सूखी रहें।",
        ],
      },
      prevention: [
        "फसल चक्र अपनाएं और लगातार एक ही खेत में टमाटर न उगाएं।",
        "प्रमाणित और उपचारित बीजों का ही प्रयोग करें।",
        "पौधों के बीच उचित दूरी रखें ताकि हवा का प्रवाह सही रहे।",
      ],
      photoUsable: true,
      seeExpertIf:
        "यदि छिड़काव के 7 दिनों बाद भी बीमारी बढ़ती है, तो अपने नजदीकी कृषि विज्ञान केंद्र (KVK) या किसान कॉल सेंटर (1800-180-1551) से संपर्क करें।",
      isPlantPhoto: true,
    },
  },
};

/** Cropped from the original. The licence asks for this credit wherever the photo is shown. */
export const SAMPLE_PHOTO = {
  src: photo,
  credit: "Clemson University, USDA Cooperative Extension Slide Series",
  source: "https://commons.wikimedia.org/wiki/File:Alternaria_solani_-_leaf_lesions.jpg",
  licence: "CC BY 3.0 US",
  licenceUrl: "https://creativecommons.org/licenses/by/3.0/us/",
};

export function pickSample(lang: Lang, scans = SCANS): Diagnosis | undefined {
  return scans[lang] ?? scans.en ?? scans.hi;
}
