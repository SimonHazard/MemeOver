import memoPortrait from "../assets/memo.svg";

export function MemoPortrait() {
	return (
		<figure aria-hidden="true" className="memo-portrait">
			<span className="memo-spark memo-spark-top">✦</span>
			<span className="memo-spark memo-spark-bottom">✧</span>
			<img src={memoPortrait} alt="" width={256} height={256} />
			<figcaption>Memo</figcaption>
		</figure>
	);
}
