import styles from "./Picture.module.css";

const DEPOSITORS = ["Ann", "Ben", "You", "Dee", "Eli"];
const at = (i: number) => 24 + i * 38;
/** Where each step happens, above the picture: deposit, prove, bet, withdraw. */
const BADGES = [60, 190, 300, 398];

function Note({ x, y }: { x: number; y: number }) {
  return (
    <>
      <circle className={styles.note} cx={x} cy={y} r="16" />
      <text className={styles.value} x={x} y={y}>
        $10
      </text>
    </>
  );
}

/** Many identical notes pass behind the moon; one comes out and nobody can say whose it was. */
export function Picture() {
  return (
    <svg
      className={styles.picture}
      viewBox="0 -34 450 230"
      role="img"
      aria-label="Five people each put an identical $10 note into the dark vault. One $10 note comes out to a fresh account, nobody can tell whose it was, and later its money goes to any address."
    >
      {DEPOSITORS.map((name, i) => (
        <g key={name}>
          <path className={styles.path} d={`M76 ${at(i)} C104 ${at(i)} 100 100 136 100`} />
          <text x="2" y={at(i)}>
            {name}
          </text>
          <Note x={60} y={at(i)} />
        </g>
      ))}
      <path className={styles.path} d="M246 100 H398" />
      <path className={styles.path} d="M391 94 L399 100 L391 106" />
      <circle className={styles.halo} cx="190" cy="100" r="52" />
      <circle className={styles.moon} cx="190" cy="100" r="46" />
      <text className={styles.inside} x="190" y="100">
        all alike
      </text>
      <Note x={300} y={100} />
      <text className={styles.out} x="294" y="134">
        new account
      </text>
      <text className={styles.out} x="406" y="134">
        anywhere
      </text>
      {BADGES.map((x, i) => (
        <g key={x}>
          <circle className={styles.badge} cx={x} cy="-18" r="12" />
          <text className={styles.number} x={x} y="-18">
            {i + 1}
          </text>
        </g>
      ))}
    </svg>
  );
}
