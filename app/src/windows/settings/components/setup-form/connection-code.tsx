import { type ParsedConnectionCode, parseConnectionCode } from "@memeover/shared";
import { Input } from "@memeover/ui/components/ui/input";
import { cn } from "@memeover/ui/lib/utils";
import { CircleCheck } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

export { type ParsedConnectionCode, parseConnectionCode } from "@memeover/shared";

interface ConnectionCodeFieldProps {
	inputClassName?: string;
	/** Called on every edit: the parsed code, or null while the field is empty or unreadable. */
	onChange: (parsed: ParsedConnectionCode | null) => void;
}

/** Reads the setup code as it is pasted, so the form's own button can connect right away. */
export function ConnectionCodeField({ inputClassName, onChange }: ConnectionCodeFieldProps) {
	const { t } = useTranslation();
	const [value, setValue] = useState("");
	const parsed = value.trim() ? parseConnectionCode(value) : null;
	const invalid = value.trim() !== "" && parsed === null;

	return (
		<div className="flex flex-col gap-2">
			<label className="font-display text-xs tracking-wide" htmlFor="connection-code">
				{t("connection.quickPaste")}
			</label>
			<Input
				id="connection-code"
				value={value}
				autoComplete="off"
				spellCheck={false}
				aria-invalid={invalid || undefined}
				aria-describedby="connection-code-status"
				onChange={(event) => {
					setValue(event.target.value);
					const next = event.target.value.trim() ? parseConnectionCode(event.target.value) : null;
					onChange(next);
				}}
				placeholder={t("connection.quickPaste_placeholder")}
				className={inputClassName}
			/>
			<p
				id="connection-code-status"
				aria-live="polite"
				className={cn(
					// Two lines reserved so a recognised code does not pull the controls below upward.
					"flex min-h-[2lh] items-start gap-1.5 text-xs font-text",
					invalid ? "text-destructive" : "text-muted-foreground",
					parsed && "text-foreground",
				)}
			>
				{parsed && (
					<CircleCheck aria-hidden="true" className="mt-px size-3.5 shrink-0 text-success" />
				)}
				{parsed
					? t("connection.quickPaste_ready", { id: parsed.guildId })
					: invalid
						? t("connection.quickPaste_invalid")
						: t("connection.quickPaste_hint")}
			</p>
		</div>
	);
}
