import type { OemBrand } from "../types/classbell";

export const ASSETS = {
  frontHero: "/src/assets/images/cartoon_students_wristwatch_1796668058090.jpg",
  photoGuide: "/src/assets/images/photo_capture_guide_1796665206120.jpg",
};

export const OEM_GUIDES: Record<
  OemBrand,
  {
    name: string;
    uiSkin: string;
    stepsEn: string[];
    stepsBn: string[];
    deepFixEn: string;
    deepFixBn: string;
  }
> = {
  xiaomi: {
    name: "Xiaomi / Redmi / POCO",
    uiSkin: "MIUI / HyperOS",
    stepsEn: [
      "Open Security app -> Manage Apps -> ClassBell",
      "Turn ON Autostart",
      "Set Battery saver to No restrictions",
    ],
    stepsBn: [
      "Security অ্যাপ -> Manage Apps -> ClassBell খুলুন",
      "Autostart চালু (ON) করুন",
      "Battery saver-এ No restrictions দিন",
    ],
    deepFixEn: "Lock ClassBell in Recent Apps (swipe down / press lock icon) and allow 'Show on Lock screen' in Other permissions.",
    deepFixBn: "Recent Apps থেকে ClassBell লক করুন এবং Other permissions-এ 'Show on Lock screen' চালু করুন।",
  },
  samsung: {
    name: "Samsung Galaxy",
    uiSkin: "One UI",
    stepsEn: [
      "Settings -> Apps -> ClassBell -> Battery",
      "Select Unrestricted",
      "Remove ClassBell from Sleeping apps",
    ],
    stepsBn: [
      "Settings -> Apps -> ClassBell -> Battery খুলুন",
      "Unrestricted নির্বাচন করুন",
      "Sleeping apps তালিকা থেকে ClassBell সরান",
    ],
    deepFixEn: "Open Device Care -> Battery -> Background usage limits -> Never auto sleeping apps -> Add ClassBell.",
    deepFixBn: "Device Care -> Battery -> Background usage limits -> Never auto sleeping apps-এ ClassBell যোগ করুন।",
  },
  oppo_realme: {
    name: "Oppo / Realme",
    uiSkin: "ColorOS / realme UI",
    stepsEn: [
      "Settings -> Apps -> ClassBell",
      "Enable Allow Auto-launch",
      "Battery usage -> Allow background activity",
    ],
    stepsBn: [
      "Settings -> Apps -> ClassBell খুলুন",
      "Allow Auto-launch চালু করুন",
      "Battery usage-এ Allow background activity দিন",
    ],
    deepFixEn: "Turn off 'Pause app activity if unused' and lock ClassBell in the recent tasks drawer.",
    deepFixBn: "'Pause app activity if unused' বন্ধ করুন এবং রিসেন্ট অ্যাপ তালিকায় লক করুন।",
  },
  vivo_iqoo: {
    name: "Vivo / iQOO",
    uiSkin: "Funtouch OS",
    stepsEn: [
      "Open iManager -> App manager -> ClassBell",
      "Enable Autostart",
      "Background power -> High background power usage",
    ],
    stepsBn: [
      "iManager -> App manager -> ClassBell খুলুন",
      "Autostart চালু করুন",
      "Background power-এ High background power usage দিন",
    ],
    deepFixEn: "Enable 'Floating window' and 'Lockscreen display' under Settings -> Apps -> ClassBell -> Permissions.",
    deepFixBn: "Settings -> Apps -> ClassBell -> Permissions থেকে Lockscreen display অনুমতি দিন।",
  },
  infinix_tecno: {
    name: "Infinix / Tecno / itel",
    uiSkin: "XOS / HiOS",
    stepsEn: [
      "Open Phone Master -> Toolbox -> Auto-start management",
      "Allow ClassBell to auto-start",
      "Settings -> Battery -> App battery -> Unrestricted",
    ],
    stepsBn: [
      "Phone Master -> Toolbox -> Auto-start খুলুন",
      "ClassBell-এর জন্য Auto-start চালু করুন",
      "Battery -> App battery-তে Unrestricted দিন",
    ],
    deepFixEn: "Disable 'Power Boost' auto-cleanup for ClassBell inside Phone Master.",
    deepFixBn: "Phone Master-এর Power Boost তালিকা থেকে ClassBell বাদ দিন।",
  },
  walton_symphony: {
    name: "Walton / Symphony",
    uiSkin: "Android Go / Stock",
    stepsEn: [
      "Settings -> Apps -> ClassBell -> Battery",
      "Choose Unrestricted",
      "Enable Notifications & Display over lock screen",
    ],
    stepsBn: [
      "Settings -> Apps -> ClassBell -> Battery খুলুন",
      "Unrestricted নির্বাচন করুন",
      "Notifications এবং Lock screen display চালু রাখুন",
    ],
    deepFixEn: "Disable DuraSpeed (if present in Settings -> DuraSpeed) for ClassBell so background alarms stay active.",
    deepFixBn: "Settings-এ DuraSpeed থাকলে ClassBell-এর জন্য সেটি বন্ধ রাখুন।",
  },
};
