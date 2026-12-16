import { FinalSeoGeoPayload } from './deckBuilder';

export interface PropertyPreset {
  slug: string;
  propertyName: string;
  brandGroup: string;
  market: string;
  defaultBaseline: {
    startBacklinks: number;
    startRefDomains: number;
  };
}

export const PROPERTY_PRESETS: PropertyPreset[] = [
  {
    slug: 'residence-inn-houston-westchase',
    propertyName: 'Residence Inn by Marriott Houston Westchase on Westheimer',
    brandGroup: 'Marriott',
    market: 'Houston, TX',
    defaultBaseline: { startBacklinks: 412, startRefDomains: 78 },
  },
  {
    slug: 'springhill-suites-louisville-downtown',
    propertyName: 'SpringHill Suites by Marriott Louisville Downtown',
    brandGroup: 'Marriott',
    market: 'Louisville, KY',
    defaultBaseline: { startBacklinks: 540, startRefDomains: 92 },
  },
  {
    slug: 'hilton-garden-inn-bloomington',
    propertyName: 'Hilton Garden Inn Bloomington',
    brandGroup: 'Hilton',
    market: 'Bloomington, IN',
    defaultBaseline: { startBacklinks: 488, startRefDomains: 84 },
  },
  {
    slug: 'homewood-suites-long-beach-airport',
    propertyName: 'Homewood Suites by Hilton Long Beach Airport',
    brandGroup: 'Hilton',
    market: 'Long Beach, CA',
    defaultBaseline: { startBacklinks: 515, startRefDomains: 89 },
  },
  {
    slug: 'hilton-garden-inn-detroit-novi',
    propertyName: 'Hilton Garden Inn Detroit/Novi',
    brandGroup: 'Hilton',
    market: 'Novi, MI',
    defaultBaseline: { startBacklinks: 390, startRefDomains: 71 },
  },
  {
    slug: 'hampton-inn-miami-wynwood',
    propertyName: 'Hampton Inn & Suites Miami Wynwood Design District',
    brandGroup: 'Hilton',
    market: 'Miami, FL',
    defaultBaseline: { startBacklinks: 625, startRefDomains: 105 },
  },
];

export function buildDemoReportPayload(slugOrName?: string): FinalSeoGeoPayload {
  const defaultPreset = PROPERTY_PRESETS[0];
  if (!defaultPreset) {
    throw new Error('PROPERTY_PRESETS must contain at least one property preset.');
  }
  const preset =
    PROPERTY_PRESETS.find(
      (p) =>
        p.slug === slugOrName ||
        p.propertyName.toLowerCase() === (slugOrName ?? '').toLowerCase()
    ) ?? defaultPreset;

  const marketCity = (preset.market.split(',')[0] ?? preset.market).toLowerCase();
  const startBl = preset.defaultBaseline.startBacklinks;
  const endBl = startBl + 184;
  const startRd = preset.defaultBaseline.startRefDomains;
  const endRd = startRd + 34;

  return {
    propertyName: preset.propertyName,
    rankBuckets: { top3: 3, pos4_10: 7, pos11_20: 14, pos21_40: 22 },
    topKeywords: [
      { keyword: `${preset.propertyName.toLowerCase()}`, ranking: 1, volume: 1900, positionGain: 4 },
      { keyword: `hotels in ${preset.market.toLowerCase()}`, ranking: 4, volume: 3600, positionGain: 7 },
      { keyword: `extended stay hotel ${marketCity}`, ranking: 3, volume: 880, positionGain: 9 },
      { keyword: `pet friendly hotel ${marketCity}`, ranking: 5, volume: 720, positionGain: 6 },
      { keyword: `hotels with breakfast ${marketCity}`, ranking: 6, volume: 590, positionGain: 11 },
      { keyword: `business hotel near ${marketCity}`, ranking: 7, volume: 480, positionGain: 5 },
      { keyword: `suite hotel ${marketCity}`, ranking: 4, volume: 390, positionGain: 4 },
      { keyword: `meeting space hotel ${marketCity}`, ranking: 8, volume: 260, positionGain: 8 },
      { keyword: `group block hotel ${marketCity}`, ranking: 9, volume: 210, positionGain: 6 },
      { keyword: `weekend stay ${marketCity}`, ranking: 10, volume: 320, positionGain: 5 },
    ],
    backlinks: {
      propertyName: preset.propertyName,
      projectStartBacklinks: startBl,
      projectEndBacklinks: endBl,
      backlinksGain: endBl - startBl,
      projectStartRefDomains: startRd,
      projectEndRefDomains: endRd,
      refDomainsGain: endRd - startRd,
      highAuthorityCount20to100: 46,
      topNewReferringDomains: ['visitdetroit.com', 'wikivoyage.org', 'tripadvisor.com'],
      topLostReferringDomains2025: ['oldtravelguide.org', 'localdirectory.net', 'cityevents.biz'],
      progressAnalysisText: `During the optimization period, total backlinks increased from ${startBl} to ${endBl}, representing a gain of ${endBl - startBl} backlinks. Referring domains grew from ${startRd} to ${endRd}, an increase of ${endRd - startRd} domains. Notably, 46 referring domains have an Authority Score between 20 and 100.`,
      excludedLowAscoreCount: 64,
      excludedBadOrDeadCount: 19,
    },
    aiVisibility: {
      visibilityScorePct: 42.5,
      brandSentimentScore: 68,
      brandMentions: 148,
      pagesCited: 37,
      shareOfVoice: [
        { hotelName: preset.propertyName, sovPct: 28.4, isClient: true },
        { hotelName: 'Courtyard Comp Property', sovPct: 24.1, isClient: false },
        { hotelName: 'Embassy Suites Comp Property', sovPct: 21.5, isClient: false },
        { hotelName: 'Hyatt House Comp Property', sovPct: 14.8, isClient: false },
        { hotelName: 'Holiday Inn Express Comp Property', sovPct: 11.2, isClient: false },
      ],
      top10CitedDomains: [
        { domain: 'tripadvisor.com', citations: 42 },
        { domain: 'marriott.com', citations: 35 },
        { domain: 'expedia.com', citations: 28 },
        { domain: 'booking.com', citations: 24 },
        { domain: 'reddit.com', citations: 19 },
        { domain: 'kayak.com', citations: 15 },
        { domain: 'yelp.com', citations: 12 },
        { domain: 'hotels.com', citations: 11 },
        { domain: 'usnews.com', citations: 9 },
        { domain: 'wikivoyage.org', citations: 7 },
      ],
      topicScores: [
        { topic: 'Extended Stay & Kitchenette Suites', visibilityPct: 58 },
        { topic: 'Complimentary Breakfast & Amenities', visibilityPct: 49 },
        { topic: 'Business Travel & Proximity', visibilityPct: 44 },
        { topic: 'Pet-Friendly Policies & Fees', visibilityPct: 36 },
        { topic: 'Family & Weekend Getaways', visibilityPct: 33 },
        { topic: 'Group Blocks & Meeting Rooms', visibilityPct: 26 },
      ],
    },
  };
}
