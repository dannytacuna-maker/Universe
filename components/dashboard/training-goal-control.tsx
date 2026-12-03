"use client";

import styles from "./training-goal-control.module.css";

type TrainingGoalControlProps = Readonly<{
  label?: string;
  onChange: (value: number) => void;
  value: number;
}>;

export function TrainingGoalControl({
  label = "Week goal",
  onChange,
  value,
}: TrainingGoalControlProps) {
  return (
    <div className={styles.root}>
      <span className={styles.label}>{label}</span>
      <div className={styles.stepper}>
        <button
          aria-label="Decrease weekly goal"
          disabled={value <= 1}
          onClick={() => onChange(Math.max(1, value - 1))}
          type="button"
        >
          −
        </button>
        <strong>
          {value}/week
        </strong>
        <button
          aria-label="Increase weekly goal"
          disabled={value >= 7}
          onClick={() => onChange(Math.min(7, value + 1))}
          type="button"
        >
          +
        </button>
      </div>
    </div>
  );
}
