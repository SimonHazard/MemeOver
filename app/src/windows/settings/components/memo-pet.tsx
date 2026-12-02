import { type CSSProperties, useState } from "react";
import face from "../assets/memo-face.svg";
import "./memo-pet.css";

const stops = [1, 0.68, 0.29, 0, 0.4, 0.73];

export function MemoPet() {
	const [walking, setWalking] = useState(false);
	const [stopIndex, setStopIndex] = useState(0);
	const nextIndex = (stopIndex + 1) % stops.length;
	const from = stops[stopIndex];
	const to = stops[nextIndex];
	const [paused, setPaused] = useState(false);

	return (
		<div className="memo-walk" data-paused={paused}>
			<div
				className="memo-walk-route"
				data-walking={walking}
				data-leftward={to < from}
				style={
					{
						"--walk-from": `${from * 100}%`,
						"--walk-to": `${to * 100}%`,
						"--walk-distance": Math.abs(to - from),
					} as CSSProperties
				}
				onAnimationEnd={(event) => {
					if (event.target !== event.currentTarget) return;
					if (walking) setStopIndex(nextIndex);
					setWalking(!walking);
				}}
			>
				<div className="memo-walker">
					<span className="memo-walker-leg" />
					<span className="memo-walker-leg" />
					<img src={face} alt="" draggable={false} width="34" height="36" />
					<button
						type="button"
						tabIndex={0}
						aria-label="Memo"
						aria-pressed={paused}
						onClick={() => setPaused(!paused)}
					/>
				</div>
			</div>
		</div>
	);
}
