export interface TokenSuggestion {
  readonly name: string
  readonly ticker: string
}

export interface TrendFixture {
  readonly id: string
  readonly title: string
  readonly minutesAgo: number
  readonly baselineTweetCount: number
  readonly tweetCount: number
  readonly keywords: Readonly<Record<string, number>>
  readonly hashtags: readonly string[]
  readonly suggestions: readonly [TokenSuggestion, ...TokenSuggestion[]]
}

// Manufactured trends from soly_trends.csv. Keep their time gaps relative to the latest sample.
// The latest sample is anchored to page load so recency filters stay useful in the demo.
export const trendFixtures: readonly TrendFixture[] = [
  {
    id: 'clavicular', title: 'Clavicular', minutesAgo: 0,
    baselineTweetCount: 4_000, tweetCount: 8_600,
    keywords: { clav: 6_364, streamer: 5_246, tiktok: 4_128, mogging: 3_010 },
    hashtags: ['#Clavicular', '#Mogging'],
    suggestions: [{ name: 'Clavicular', ticker: 'PSL' }],
  },
  {
    id: '67', title: '67', minutesAgo: 14,
    baselineTweetCount: 7_000, tweetCount: 24_500,
    keywords: { '67': 17_150, '67 kid': 13_965, brainrot: 10_780, 'six seven': 7_595 },
    hashtags: ['#67', '#SixSeven'],
    suggestions: [{ name: '67', ticker: '67KID' }],
  },
  {
    id: 'cuffem', title: 'Cuffem', minutesAgo: 39,
    baselineTweetCount: 3_200, tweetCount: 3_400,
    keywords: { cuffem: 2_244, monsta: 1_802, monster: 1_360, gangsta: 918, tiktok: 476, streamer: 272 },
    hashtags: ['#Cuffem', '#Monsta'],
    suggestions: [{ name: 'Cuffem', ticker: 'CUFFM' }],
  },
  {
    id: 'jshock', title: 'Jshock', minutesAgo: 67,
    baselineTweetCount: 1_500, tweetCount: 1_150,
    keywords: { jshock: 851, streamer: 702, 'shock o’clock': 552, mukbang: 402 },
    hashtags: ['#Jshock', '#ShockOClock'],
    suggestions: [{ name: 'Jshock', ticker: 'JSHK' }],
  },
  {
    id: 'kirkified-iron-man', title: 'kirkified iron man', minutesAgo: 102,
    baselineTweetCount: 2_000, tweetCount: 5_600,
    keywords: { kirk: 3_920, 'kirkified iron man': 3_192 },
    hashtags: ['#KirkifiedIronMan', '#Kirk'],
    suggestions: [{ name: 'kirkified iron man', ticker: 'KIRK' }],
  },
  {
    id: 'major-bounce', title: 'Major Bounce', minutesAgo: 157,
    baselineTweetCount: 600, tweetCount: 780,
    keywords: { 'major bounce': 515, 'toy soldiers': 413, instagram: 312 },
    hashtags: ['#MajorBounce', '#ToySoldiers'],
    suggestions: [{ name: 'Major Bounce', ticker: 'MJRBO' }],
  },
  {
    id: 'gta-6', title: 'GTA 6', minutesAgo: 222,
    baselineTweetCount: 38_000, tweetCount: 42_000,
    keywords: { 'gta 6': 31_080, gta: 25_620, lucia: 20_160, mandy: 14_700 },
    hashtags: ['#GTA6', '#GTA'],
    suggestions: [{ name: 'GTA 6', ticker: 'GTA6' }],
  },
  {
    id: 'bad-dating-coach-guy', title: 'Bad Dating Coach Guy', minutesAgo: 302,
    baselineTweetCount: 400, tweetCount: 430,
    keywords: { datingtransformation: 301, 'dating coach': 245, instagram: 189 },
    hashtags: ['#DatingCoach', '#DatingTransformation'],
    suggestions: [{ name: 'Bad Dating Coach Guy', ticker: 'BDCG' }],
  },
  {
    id: 'palm-beach-pete', title: 'Palm Beach Pete', minutesAgo: 432,
    baselineTweetCount: 3_500, tweetCount: 2_900,
    keywords: { 'palm beach pete': 1_914, 'epstein look-alike': 1_537, tiktok: 1_160, instagram: 783 },
    hashtags: ['#PalmBeachPete', '#PalmBeach'],
    suggestions: [{ name: 'Palm Beach Pete', ticker: 'PBP' }],
  },
  {
    id: 'speed', title: 'Speed', minutesAgo: 642,
    baselineTweetCount: 8_600, tweetCount: 17_200,
    keywords: { speed: 12_728, 'speed memes': 10_492, 'speed trying not to laugh': 8_256 },
    hashtags: ['#Speed', '#SpeedMemes'],
    suggestions: [{ name: 'Speed', ticker: 'SPEED' }],
  },
  {
    id: 'nayib-bukele', title: 'Nayib Bukele', minutesAgo: 992,
    baselineTweetCount: 10_000, tweetCount: 9_100,
    keywords: { 'nayib bukele': 6_370, bukele: 5_187, 'el salvador': 4_004, haiti: 2_821 },
    hashtags: ['#NayibBukele', '#ElSalvador'],
    suggestions: [{ name: 'Nayib Bukele', ticker: 'BUKLE' }],
  },
  {
    id: 'gilla', title: 'Gilla', minutesAgo: 1_592,
    baselineTweetCount: 100, tweetCount: 210,
    keywords: { gilla: 139, vr: 111, tiktok: 84, instagram: 57, youtube: 29 },
    hashtags: ['#Gilla', '#VR'],
    suggestions: [{ name: 'Gilla', ticker: 'GILLA' }],
  },
  {
    id: 'amlo', title: 'AMLO ¡Ahí están las masacres!, je, je', minutesAgo: 2_992,
    baselineTweetCount: 3_400, tweetCount: 6_800,
    keywords: { amlo: 5_032, 'memes mexicanos': 4_148 },
    hashtags: ['#AMLO', '#MemesMexicanos'],
    suggestions: [{ name: 'AMLO Masacres', ticker: 'AMLO' }],
  },
]
