import styles from "./Picture.module.css";

const DEPOSITORS = ["Ann", "Ben", "You", "Dee", "Eli"];
const at = (i: number) => 24 + i * 38;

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
      viewBox="0 0 360 200"
      role="img"
      aria-label="Five people each put an identical $10 note into the dark vault. One $10 note comes out under a new name, and nobody can tell whose it was."
    >
      {DEPOSITORS.map((name, i) => (
        <g key={name}>
          <path className={styles.path} d={`M76 ${at(i)} C120 ${at(i)} 126 100 170 100`} />
          <text className={styles.name} x="8" y={at(i)}>
            {name}
          </text>
          <Note x={60} y={at(i)} />
        </g>
      ))}
      <path className={styles.path} d="M180 100 H296" />
      <circle className={styles.halo} cx="180" cy="100" r="62" />
      <circle className={styles.moon} cx="180" cy="100" r="56" />
      <text className={styles.inside} x="180" y="100">
        all alike
      </text>
      <Note x={312} y={100} />
      <text className={styles.out} x="312" y="134">
        new name
      </text>
      <text className={styles.out} x="312" y="66">
        whose?
      </text>
    </svg>
  );
}
