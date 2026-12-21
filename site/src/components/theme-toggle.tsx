import { EASE_OUT } from "@memeover/ui/lib/motion";
import { Moon, Sun } from "lucide-react";
import { type MouseEvent, useEffect, useState } from "react";
import { flushSync } from "react-dom";

export default function ThemeToggle({ label }: { label: string }) {
	const [dark, setDark] = useState(false);

	useEffect(() => {
		setDark(document.documentElement.classList.contains("dark"));
	}, []);

	function applyTheme(next: boolean) {
		const root = document.documentElement;
		root.classList.add("theme-switching");
		setDark(next);
		root.classList.toggle("dark", next);
		const chrome = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
		const color = next ? chrome?.dataset.dark : chrome?.dataset.light;
		if (chrome && color) chrome.content = color;
		try {
			localStorage.setItem("theme", next ? "dark" : "light");
		} catch {
			// The current page still uses the selected theme when storage is disabled.
		}
		requestAnimationFrame(() =>
			requestAnimationFrame(() => root.classList.remove("theme-switching")),
		);
	}

	function toggle(event: MouseEvent<HTMLButtonElement>) {
		const next = !dark;
		const root = document.documentElement;
		if (
			!document.startViewTransition ||
			window.matchMedia("(prefers-reduced-motion: reduce)").matches
		) {
			applyTheme(next);
			return;
		}
		const rect = event.currentTarget.getBoundingClientRect();
		const x = rect.left + rect.width / 2;
		const y = rect.top + rect.height / 2;
		const radius = Math.hypot(
			Math.max(x, window.innerWidth - x),
			Math.max(y, window.innerHeight - y),
		);
		let applied = false;
		root.classList.add("theme-transition");
		try {
			const transition = document.startViewTransition(() => {
				applied = true;
				flushSync(() => applyTheme(next));
			});
			void transition.ready
				.then(() => {
					root.animate(
						{
							clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`],
						},
						{
							duration: 360,
							easing: `cubic-bezier(${EASE_OUT.join(",")})`,
							pseudoElement: "::view-transition-new(root)",
						},
					);
				})
				.catch(() => {
					if (!applied) applyTheme(next);
				});
			void transition.finished
				.catch(() => {})
				.finally(() => root.classList.remove("theme-transition"));
		} catch {
			root.classList.remove("theme-transition");
			if (!applied) applyTheme(next);
		}
	}

	return (
		<button
			type="button"
			onClick={toggle}
			aria-label={label}
			aria-pressed={dark}
			className="site-nb-action inline-flex size-11 cursor-pointer items-center justify-center rounded-lg border-2 border-foreground bg-background shadow-[2px_2px_0px_0px_var(--nb-shadow)] hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
		>
			<span className="relative size-5" aria-hidden="true">
				<Sun
					className={`theme-icon absolute inset-0 size-5 ${
						dark ? "opacity-100 scale-100 rotate-0" : "opacity-0 scale-75 -rotate-45"
					}`}
				/>
				<Moon
					className={`theme-icon absolute inset-0 size-5 ${
						dark ? "opacity-0 scale-75 rotate-45" : "opacity-100 scale-100 rotate-0"
					}`}
				/>
			</span>
		</button>
	);
}
