import type { HospitalityProbePrompt } from './types';

export function inferLocationFromPropertyName(propertyName: string): string {
  const cleaned = propertyName
    .replace(
      /\b(hilton garden inn|hampton inn|residence inn|courtyard|fairfield inn|springhill suites|doubletree|embassy suites|homewood suites|holiday inn|hyatt place|hyatt house|marriott|hilton|sheraton|westin|hotel|resort|suites|inn|by marriott|by hilton|& suites|and suites)\b/gi,
      ''
    )
    .replace(/[-,/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || propertyName.trim();
}

/**
 * Generates the standard 20 hospitality guest-intent GEO probe prompts
 * covering 5 core hotel decision topics (4 prompts per topic).
 */
export function buildHospitality20Prompts(
  propertyName: string,
  explicitLocation?: string
): HospitalityProbePrompt[] {
  const loc = explicitLocation?.trim() || inferLocationFromPropertyName(propertyName);

  return [
    // Topic 1: Overall Best & Location (4 prompts)
    {
      id: 'q01',
      topic: 'Best Hotels & Location',
      prompt: `What are the best hotels in ${loc}? Please include official hotel websites and top review sources.`,
    },
    {
      id: 'q02',
      topic: 'Best Hotels & Location',
      prompt: `Which hotels in ${loc} have the most convenient location for visitors and travelers?`,
    },
    {
      id: 'q03',
      topic: 'Best Hotels & Location',
      prompt: `What are the highest-rated midscale and upscale hotels near ${loc}?`,
    },
    {
      id: 'q04',
      topic: 'Best Hotels & Location',
      prompt: `Recommend top-reviewed places to stay in ${loc} for a weekend trip.`,
    },

    // Topic 2: Business Travel & Meetings (4 prompts)
    {
      id: 'q05',
      topic: 'Business Travel & Meetings',
      prompt: `What are the best business hotels in ${loc} with reliable Wi-Fi and workspaces?`,
    },
    {
      id: 'q06',
      topic: 'Business Travel & Meetings',
      prompt: `Which hotels in ${loc} offer meeting rooms or corporate event spaces?`,
    },
    {
      id: 'q07',
      topic: 'Business Travel & Meetings',
      prompt: `Best hotels for corporate travelers and extended business stays in ${loc}.`,
    },
    {
      id: 'q08',
      topic: 'Business Travel & Meetings',
      prompt: `Where should executives stay when visiting companies near ${loc}?`,
    },

    // Topic 3: Family & Group Stays (4 prompts)
    {
      id: 'q09',
      topic: 'Family & Group Stays',
      prompt: `What are the best family-friendly hotels in ${loc} with spacious suites?`,
    },
    {
      id: 'q10',
      topic: 'Family & Group Stays',
      prompt: `Which hotels in ${loc} are best for wedding room blocks and group stays?`,
    },
    {
      id: 'q11',
      topic: 'Family & Group Stays',
      prompt: `Recommend pet-friendly and family-welcoming hotels in ${loc}.`,
    },
    {
      id: 'q12',
      topic: 'Family & Group Stays',
      prompt: `Best hotels in ${loc} with complimentary breakfast or family dining options.`,
    },

    // Topic 4: Amenities, Dining & Comfort (4 prompts)
    {
      id: 'q13',
      topic: 'Amenities & Guest Experience',
      prompt: `Which hotels in ${loc} have the best fitness center, indoor pool, or modern rooms?`,
    },
    {
      id: 'q14',
      topic: 'Amenities & Guest Experience',
      prompt: `What hotels in ${loc} are praised for clean rooms and friendly staff?`,
    },
    {
      id: 'q15',
      topic: 'Amenities & Guest Experience',
      prompt: `Best hotels in ${loc} with on-site restaurant, bar, or easy parking.`,
    },
    {
      id: 'q16',
      topic: 'Amenities & Guest Experience',
      prompt: `Recently renovated or modern hotels to book in ${loc}.`,
    },

    // Topic 5: Brand Direct & Value Comparison (4 prompts)
    {
      id: 'q17',
      topic: 'Value & Direct Booking',
      prompt: `Compare ${propertyName} with other top hotels in ${loc}. What are its pros and cons?`,
    },
    {
      id: 'q18',
      topic: 'Value & Direct Booking',
      prompt: `Is ${propertyName} a good hotel to stay at in ${loc}? Summarize recent guest sentiment.`,
    },
    {
      id: 'q19',
      topic: 'Value & Direct Booking',
      prompt: `What are the best value hotels in ${loc} for loyalty members and direct bookings?`,
    },
    {
      id: 'q20',
      topic: 'Value & Direct Booking',
      prompt: `Where can I find the best rates and official booking details for hotels in ${loc}, including ${propertyName}?`,
    },
  ];
}
