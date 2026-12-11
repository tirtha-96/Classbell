import type { AppLanguage } from "../types/classbell";

export const FIRST_SCAN_NOTICE: Record<
  AppLanguage,
  {
    title: string;
    body: string;
    confirmBtn: string;
    readPrivacyBtn: string;
  }
> = {
  bn: {
    title: "স্ক্যান করার আগে জেনে নিন",
    body: "স্ক্যান করলে ছবিটা Google এর AI তে পাঠানো হবে। ছবিতে নাম বা রোল নম্বর থাকলে চাইলে আগে ঢেকে বা কেটে নিন।",
    confirmBtn: "বুঝেছি, স্ক্যান করুন",
    readPrivacyBtn: "Privacy Policy পড়ুন",
  },
  en: {
    title: "Before your first scan",
    body: "When you scan, this image will be sent to Google's AI to read the routine. If your name or roll number is visible in the photo, you may cover or crop it out first.",
    confirmBtn: "Got it, scan",
    readPrivacyBtn: "Read Privacy Policy",
  },
};
