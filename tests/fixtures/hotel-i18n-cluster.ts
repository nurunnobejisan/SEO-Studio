/**
 * Synthetic WS2 en+bn hotel cluster. Example.com domains and generic copy only;
 * no client URLs, names, amenities, prices or measurements. All localized copy
 * is operator-authored in this fixture and stays `humanReviewed: false` in the
 * BN eval pipeline until an operator signs it off.
 */

import type { MetaTagInput } from "../../src/core/tools/meta-tags.ts";
import type { HotelFormInput } from "../../src/core/tools/schema-builder.ts";

export const HOTEL_I18N_EN_URL = "https://hotel.example.com/en/rooms";
export const HOTEL_I18N_BN_URL = "https://hotel.example.com/bn/rooms";
export const HOTEL_I18N_X_DEFAULT = "https://hotel.example.com/rooms";

export const HOTEL_I18N_META: MetaTagInput = {
  title: "Example Hotel | Dhaka",
  description: "Example Hotel in Dhaka. Operator-authored English copy.",
  canonicalUrl: HOTEL_I18N_EN_URL,
  robotsIndex: "index",
  robotsFollow: "follow",
  ogTitle: "",
  ogDescription: "",
  ogImage: "",
  ogType: "website",
  twitterCard: "summary_large_image",
  hreflangRows: [
    { lang: "en", url: HOTEL_I18N_EN_URL },
    { lang: "bn", url: HOTEL_I18N_BN_URL },
    { lang: "x-default", url: HOTEL_I18N_X_DEFAULT },
  ],
  languageVariants: [
    {
      lang: "bn",
      title: "আমাদের হোটেলে স্বাগতম",
      description: "বাংলাদেশের সেরা হোটেল বুকিং",
      url: HOTEL_I18N_BN_URL,
    },
  ],
};

export const HOTEL_I18N_HOTEL: HotelFormInput = {
  name: "Example Hotel",
  url: HOTEL_I18N_EN_URL,
  image: [],
  telephone: "",
  address: {
    streetAddress: "",
    addressLocality: "Dhaka",
    addressRegion: "",
    postalCode: "",
    addressCountry: "",
  },
  geo: { latitude: "", longitude: "" },
  priceRange: "",
  starRating: "",
  amenityFeature: [],
  checkinTime: "",
  checkoutTime: "",
  sameAs: [],
  languageVariants: [
    {
      lang: "en",
      name: "Example Hotel",
      description: "Operator-authored English hotel description.",
    },
    {
      lang: "bn",
      name: "আমাদের হোটেল",
      description: "আন্তর্জাতিক মানের হোটেল",
    },
  ],
};

/** A mixed-script title used to verify the BN name gate rejects ambiguity. */
export const HOTEL_I18N_MIXED_TITLE = "Example Hotel আমাদের হোটেল";
