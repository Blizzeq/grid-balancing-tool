const TERMS: Array<[string, string]> = [
  [
    "Open position",
    "Energy you still have too much of, or too little of, in one quarter of an hour.",
  ],
  [
    "Day-ahead price",
    "The price fixed at the auction the day before. Results in the quick games are counted against it.",
  ],
  [
    "Imbalance price",
    "What an open position is settled at after delivery. Everyone gets the same price. It rises above day-ahead when the system is short and falls below it when there is too much energy.",
  ],
  [
    "System forecast",
    "An estimate of whether the whole country will have too much or too little energy. It gets better close to delivery and it is sometimes wrong.",
  ],
  [
    "Duty to balance",
    "Real companies on this market have to aim for balance, and the system operator checks. The game only counts money.",
  ],
  [
    "Good call",
    "The choice with the best expected result. Doubling also has to be expected to earn 30 PLN for each extra MWh, because a miss costs twice as much.",
  ],
];

export function Glossary() {
  return (
    <details className="group rounded-lg border border-border">
      <summary className="cursor-pointer px-4 py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
        What do these words mean?
      </summary>
      <dl className="grid gap-3 px-4 pb-4 text-sm leading-relaxed sm:grid-cols-[9rem_1fr]">
        {TERMS.map(([term, meaning]) => (
          <div key={term} className="contents">
            <dt className="font-medium">{term}</dt>
            <dd className="max-w-[68ch] text-muted-foreground max-sm:-mt-2">{meaning}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
