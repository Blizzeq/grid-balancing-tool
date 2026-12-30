"use client";

import { useState } from "react";

import { Input } from "@/components/ui/input";

function parse(text: string): number {
  return text.trim() === "" ? Number.NaN : Number(text.replace(",", "."));
}

/**
 * A number input that keeps what was typed. A plain controlled number input
 * rewrites "-" and "1." while the user is still typing, and turns an empty
 * field into 0.
 */
export function NumberField({
  value,
  onValueChange,
  ...props
}: {
  /** NaN while the field is empty or not a number yet. */
  value: number;
  onValueChange: (value: number) => void;
} & Omit<React.ComponentProps<typeof Input>, "value" | "onChange" | "type">) {
  const [text, setText] = useState(String(value));
  const shown = Object.is(parse(text), value) ? text : Number.isNaN(value) ? "" : String(value);

  return (
    <Input
      {...props}
      type="text"
      autoComplete="off"
      aria-invalid={Number.isNaN(value) || undefined}
      value={shown}
      onChange={(event) => {
        setText(event.target.value);
        onValueChange(parse(event.target.value));
      }}
    />
  );
}
