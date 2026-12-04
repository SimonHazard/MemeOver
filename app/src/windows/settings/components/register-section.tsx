import type { ComponentType, ReactNode } from "react";
import { useId } from "react";

export function RegisterSection({
	title,
	icon: Icon,
	children,
}: {
	title: string;
	icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
	children: ReactNode;
}) {
	const titleId = useId();
	return (
		<section className="memo-register-section" aria-labelledby={titleId}>
			<h2 id={titleId}>
				<Icon aria-hidden={true} />
				{title}
			</h2>
			<div className="memo-register-rows">{children}</div>
		</section>
	);
}
