/** Fictional squads for the simulated match. Eleven batters each, in batting order. */
const ROSTERS: Readonly<Record<string, readonly string[]>> = {
  HYD: [
    'Arjun Rao',
    'Vikram Reddy',
    'Karthik Naidu',
    'Rohit Verma',
    'Sai Teja',
    'Manish Goud',
    'Imran Khan',
    'Pranav Kumar',
    'Dev Sharma',
    'Nikhil Raju',
    'Harsha Vardhan',
  ],
  MUM: [
    'Aditya Patil',
    'Rahul Deshmukh',
    'Siddharth Joshi',
    'Omkar Kulkarni',
    'Yash Pawar',
    'Tushar More',
    'Kunal Shah',
    'Varun Iyer',
    'Mihir Gokhale',
    'Aman Chavan',
    'Sanjay Naik',
  ],
};

/** Team codes in the order they bat. Innings 1 is the first, innings 2 the second, and so on. */
export const TEAMS = ['HYD', 'MUM'] as const;

export function rosterFor(team: string): readonly string[] {
  const roster = ROSTERS[team];
  if (roster === undefined) {
    throw new Error(`No roster for team "${team}"`);
  }
  return roster;
}

/** The batter at a position in the order. Clamped, so a bad index can never produce undefined. */
export function batterAt(team: string, index: number): string {
  const roster = rosterFor(team);
  return roster[Math.min(Math.max(index, 0), roster.length - 1)] ?? 'Unknown';
}
