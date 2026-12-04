import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

export default function ThemeToggle({ label }: { label: string }) {
	const [dark, setDark] = useState(false);

	useEffect(() => {
		setDark(document.documentElement.classList.contains("dark"));
	}, []);

	function toggle() {
		const next = !dark;
		setDark(next);
		document.documentElement.classList.toggle("dark", next);
		const chrome = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
		const color = next ? chrome?.dataset.dark : chrome?.dataset.light;
		if (chrome && color) chrome.content = color;
		try {
			localStorage.setItem("theme", next ? "dark" : "light");
		} catch {
			// The current page still uses the selected theme when storage is disabled.
		}
	}

	return (
		<button
			type="button"
			onClick={toggle}
			aria-label={label}
			aria-pressed={dark}
			className="inline-flex size-11 cursor-pointer items-center justify-center rounded-lg border-2 border-foreground bg-background shadow-[2px_2px_0px_0px_var(--nb-shadow)] transition-[background-color,box-shadow,transform,translate] duration-200 hover:bg-accent motion-safe:active:translate-x-0.5 motion-safe:active:translate-y-0.5 active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
		>
			{dark ? (
				<Sun className="size-5" aria-hidden="true" />
			) : (
				<Moon className="size-5" aria-hidden="true" />
			)}
		</button>
	);
}
