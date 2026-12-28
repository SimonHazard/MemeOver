import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { Check, Clipboard } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { IconSwap } from "./icon-swap";

export function CopyButton({
	value,
	label,
	disabled = false,
	size = "sm",
}: {
	value: string;
	label: string;
	disabled?: boolean;
	/** Match the height of neighbouring action buttons. */
	size?: "sm" | "default";
}) {
	const { t } = useTranslation();
	const [copied, setCopied] = useState(false),
		timer = useRef<ReturnType<typeof setTimeout> | null>(null),
		mounted = useRef(true);
	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
			if (timer.current) clearTimeout(timer.current);
		};
	}, []);
	const copy = async () => {
		try {
			await navigator.clipboard.writeText(value);
			if (!mounted.current) return;
			setCopied(true);
			if (timer.current) clearTimeout(timer.current);
			timer.current = setTimeout(() => setCopied(false), 1500);
		} catch {
			toast.error(t("motion.copyError"));
		}
	};
	return (
		<NbButton
			variant="outline"
			size={size}
			disabled={disabled || !value}
			onClick={() => void copy()}
		>
			<IconSwap id={copied ? "copied" : "copy"}>
				{copied ? <Check size={16} /> : <Clipboard size={16} />}
			</IconSwap>
			{label}
			<span className="sr-only" aria-live="polite">
				{copied ? t("motion.copied") : ""}
			</span>
		</NbButton>
	);
}
