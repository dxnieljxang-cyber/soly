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

// Replace these classroom examples with the team dataset. Ages are relative to page load.
export const trendFixtures: readonly TrendFixture[] = [
  {
    id: 'midnight-coffee', title: 'Midnight Coffee Map', minutesAgo: 18,
    baselineTweetCount: 1800, tweetCount: 2400,
    keywords: { coffee: 1380, exams: 900, campus: 800 },
    hashtags: ['#MidnightCoffee', '#StudyFuel'],
    suggestions: [
      { name: 'Midnight Mocha', ticker: 'MOCHA' },
      { name: 'Campus Coffee', ticker: 'CAFE' },
    ],
  },
  {
    id: 'campus-cat', title: 'Campus Cat Courier', minutesAgo: 42,
    baselineTweetCount: 3700, tweetCount: 6500,
    keywords: { cat: 4100, campus: 2300, delivery: 900 },
    hashtags: ['#CampusCat', '#PawPost'],
    suggestions: [
      { name: 'Paw Post', ticker: 'PAW' },
      { name: 'Campus Cat', ticker: 'CATC' },
    ],
  },
  {
    id: 'robot-race', title: 'Sidewalk Robot Race', minutesAgo: 95,
    baselineTweetCount: 2000, tweetCount: 3300,
    keywords: { robots: 2600, racing: 1000, engineering: 700 },
    hashtags: ['#RobotRace', '#BotLeague'],
    suggestions: [
      { name: 'Bot Lap', ticker: 'BLAP' },
      { name: 'Sidewalk Racer', ticker: 'RACE' },
    ],
  },
  {
    id: 'commuter-bingo', title: 'Commuter Bingo', minutesAgo: 360,
    baselineTweetCount: 1950, tweetCount: 2100,
    keywords: { transit: 1650, commute: 1100, bingo: 530 },
    hashtags: ['#CommuterBingo', '#TrainStories'],
    suggestions: [
      { name: 'Bingo Express', ticker: 'BNGO' },
      { name: 'Rush Hour', ticker: 'RUSH' },
    ],
  },
  {
    id: 'thrift-swap', title: 'Weekend Thrift Swap', minutesAgo: 1300,
    baselineTweetCount: 840, tweetCount: 970,
    keywords: { thrift: 620, fashion: 420, reuse: 180 },
    hashtags: ['#ThriftSwap', '#SecondHand'],
    suggestions: [
      { name: 'Thrift Loop', ticker: 'LOOP' },
      { name: 'Swap Club', ticker: 'SWAP' },
    ],
  },
  {
    id: 'rooftop-aurora', title: 'Rooftop Aurora Watch', minutesAgo: 12_240,
    baselineTweetCount: 9000, tweetCount: 14_000,
    keywords: { aurora: 10_100, rooftop: 3000, stargazing: 2300 },
    hashtags: ['#AuroraWatch', '#CitySky'],
    suggestions: [
      { name: 'Rooftop Glow', ticker: 'GLOW' },
      { name: 'City Aurora', ticker: 'AURA' },
    ],
  },
]
