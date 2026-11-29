export interface TrainedKeywordRow {
  pageId: string;
  pageName: string;
  path: string;
  keyword: string;
  volume: number;
  kd: number;
  bucket: string;
  currentRank: string;
  rationale: string;
  placement: string;
}

export interface KeywordBucketGroup {
  bucketName: string;
  keywords: Array<{
    keyword: string;
    volume: number;
    kd: number;
  }>;
}

export interface TrainedKeywordDeliverable {
  id: string;
  propertyName: string;
  brand: string;
  city: string;
  state: string;
  url: string;
  propertyType: "Full Flag Brand" | "Soft Brand.com" | "Large Independent" | "SMB Independent" | "Venue";
  managementGroup: string;
  totalVolume: number;
  avgKd: number;
  matrix: TrainedKeywordRow[];
  bucketsData: KeywordBucketGroup[];
}

/**
 * Fictional sample fixtures for demo mode only. Real tenant deliverables load
 * from authenticated Supabase rows or operator CSV/XLSX imports.
 */
export const TRAINED_KEYWORD_DELIVERABLES: TrainedKeywordDeliverable[] = [
  {
    id: "harborview-crest-astoria",
    propertyName: "Harborview Crest Hotel",
    brand: "Crestline Collection",
    city: "Astoria",
    state: "OR",
    url: "https://harborview-crest.example.com/overview",
    propertyType: "Full Flag Brand",
    managementGroup: "Demo Hospitality Group",
    totalVolume: 8420,
    avgKd: 34,
    matrix: [
      {
        pageId: "overview",
        pageName: "Hotel Overview",
        path: "/overview",
        keyword: "waterfront hotel astoria oregon",
        volume: 3600,
        kd: 38,
        bucket: "Waterfront / Stay",
        currentRank: "Sample Fixture",
        rationale:
          "Demo fixture pairing high-intent coastal stay demand with primary brand landing metadata and introductory heading.",
        placement: "Place in Meta Title before brand, primary H1 heading, and lead overview paragraph.",
      },
      {
        pageId: "accommodations",
        pageName: "Suites & Rooms",
        path: "/rooms",
        keyword: "bay view hotel suites astoria",
        volume: 880,
        kd: 29,
        bucket: "Rooms",
        currentRank: "Sample Fixture",
        rationale:
          "Demo room-category keyword targeting guests comparing suite layouts and direct-booking view amenities.",
        placement: "Include in Rooms H1, suite comparison cards, and room offer metadata.",
      },
      {
        pageId: "dining",
        pageName: "Harbor Dining",
        path: "/dining",
        keyword: "seafood restaurant waterfront astoria",
        volume: 2400,
        kd: 42,
        bucket: "Dining",
        currentRank: "Sample Fixture",
        rationale:
          "Demo on-site dining term aligning coastal menu highlights with non-guest local restaurant searches.",
        placement: "Feature in dining title tag, H2 menu overview, and FoodEstablishment schema.",
      },
      {
        pageId: "events",
        pageName: "Meetings & Events",
        path: "/events",
        keyword: "coastal conference venue astoria or",
        volume: 640,
        kd: 24,
        bucket: "Meetings & Events",
        currentRank: "Sample Fixture",
        rationale:
          "Low-competition demo B2B venue target focused on small retreats, harbor views, and flexible meeting rooms.",
        placement: "Use in Events H1, capacity specification table, and RFP inquiry CTA.",
      },
      {
        pageId: "offers",
        pageName: "Seasonal Packages",
        path: "/offers",
        keyword: "oregon coast getaway packages",
        volume: 900,
        kd: 36,
        bucket: "Offers & Packages",
        currentRank: "Sample Fixture",
        rationale:
          "Seasonal weekend package demand supporting direct-booking incentives over OTA listings.",
        placement: "Add to Offers hub H1 and structured Offer descriptions.",
      },
    ],
    bucketsData: [
      {
        bucketName: "Waterfront & Local Stay",
        keywords: [
          { keyword: "waterfront hotel astoria oregon", volume: 3600, kd: 38 },
          { keyword: "boutique harbor stay astoria", volume: 720, kd: 27 },
          { keyword: "columbia riverfront hotel", volume: 590, kd: 31 },
        ],
      },
      {
        bucketName: "Rooms & Suites",
        keywords: [
          { keyword: "bay view hotel suites astoria", volume: 880, kd: 29 },
          { keyword: "king suite balcony oregon coast", volume: 480, kd: 33 },
        ],
      },
      {
        bucketName: "Dining & Offers",
        keywords: [
          { keyword: "seafood restaurant waterfront astoria", volume: 2400, kd: 42 },
          { keyword: "oregon coast getaway packages", volume: 900, kd: 36 },
        ],
      },
    ],
  },
  {
    id: "pinecone-lodge-bend",
    propertyName: "Pinecone Lodge & Spa",
    brand: "Independent Luxury",
    city: "Bend",
    state: "OR",
    url: "https://pinecone-lodge.example.com",
    propertyType: "Large Independent",
    managementGroup: "Demo Hospitality Group",
    totalVolume: 6150,
    avgKd: 31,
    matrix: [
      {
        pageId: "overview",
        pageName: "Lodge Overview",
        path: "/",
        keyword: "luxury mountain lodge bend oregon",
        volume: 2900,
        kd: 39,
        bucket: "Mountain / Resort",
        currentRank: "Sample Fixture",
        rationale:
          "Demo flagship term anchoring high-margin mountain resort stays directly on the property homepage.",
        placement: "Place in primary Meta Title, H1, and LodgingBusiness summary copy.",
      },
      {
        pageId: "spa",
        pageName: "Forest Spa Retreat",
        path: "/spa",
        keyword: "resort spa treatments bend or",
        volume: 1400,
        kd: 28,
        bucket: "Spa & Wellness",
        currentRank: "Sample Fixture",
        rationale:
          "Demo wellness keyword highlighting thermal pools, pine aromatherapy, and day-pass bookings.",
        placement: "Use in Spa page title, H1, and DaySpa JSON-LD service list.",
      },
      {
        pageId: "cabins",
        pageName: "Private Cabins",
        path: "/cabins",
        keyword: "pet friendly cabins near cascade lakes",
        volume: 1100,
        kd: 26,
        bucket: "Amenities",
        currentRank: "Sample Fixture",
        rationale:
          "Demo amenity-driven intent capturing travelers with pets and trail-access requirements.",
        placement: "Feature in Cabins H1, amenity bullets, and pet policy FAQ block.",
      },
      {
        pageId: "weddings",
        pageName: "Alpine Weddings",
        path: "/weddings",
        keyword: "outdoor mountain wedding venue bend",
        volume: 750,
        kd: 31,
        bucket: "Weddings",
        currentRank: "Sample Fixture",
        rationale:
          "Seasonal alpine wedding search intent with clear venue gallery and catering scope.",
        placement: "Place in Weddings page Meta Title and seasonal inquiry guide.",
      },
    ],
    bucketsData: [
      {
        bucketName: "Mountain Resort",
        keywords: [
          { keyword: "luxury mountain lodge bend oregon", volume: 2900, kd: 39 },
          { keyword: "bend boutique ski lodge", volume: 820, kd: 34 },
        ],
      },
      {
        bucketName: "Spa & Amenities",
        keywords: [
          { keyword: "resort spa treatments bend or", volume: 1400, kd: 28 },
          { keyword: "pet friendly cabins near cascade lakes", volume: 1100, kd: 26 },
        ],
      },
    ],
  },
];
