import { Field } from "../ui/Field/Field";

export const cleanAddress = (typed: string) => typed.trim().toUpperCase();
/** The shape only; the network has the last word on the address. */
export const isAddress = (to: string) => /^G[A-Z0-9]{55}$/.test(to);

interface Props {
  value: string;
  onChange: (value: string) => void;
  malformed: boolean;
}

/** Where money of a hidden account goes. Nothing fills it in unasked. */
export function AddressField({ value, onChange, malformed }: Props) {
  return (
    <>
      <p>
        The address must already hold these dollars, or be set up to. Do not use an exchange's deposit address
        that needs a memo: none is sent, so the money is lost.
      </p>
      <Field
        label="Address"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        error={malformed ? "An address is 56 letters and digits, starting with G." : undefined}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
      />
    </>
  );
}
