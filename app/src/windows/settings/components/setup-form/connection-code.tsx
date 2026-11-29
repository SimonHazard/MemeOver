import { parseConnectionCode, tryParseUrl } from "@memeover/shared";
import { Input } from "@memeover/ui/components/ui/input";
import { cn } from "@memeover/ui/lib/utils";
import { CircleCheck } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { SetupSchema } from "./schema";

export function useConnectionCode(savedWsUrl: string) {
	const [draft, setDraft] = useState<{ value: string; fallbackWsUrl: string } | null>(null);
	const value = draft?.value ?? "";
	const parsed = parseConnectionCode(value);
	const result =
		parsed && draft
			? SetupSchema.safeParse({
					...parsed,
					wsUrl: parsed.wsUrl ?? draft.fallbackWsUrl,
					expertMode: false,
				})
			: null;
	const values = result?.success ? result.data : null;
	const invalidField = result?.error?.issues[0]?.path[0];
	const error =
		!value.trim() || values
			? null
			: invalidField === "wsUrl"
				? "connection.quickPaste_invalidUrl"
				: invalidField === "token"
					? "connection.quickPaste_missingToken"
					: "connection.quickPaste_invalid";

	return {
		value,
		values,
		error,
		// The same draft must still point to the same bot if Discord changes the saved address.
		onChange: (value: string) =>
			setDraft((previous) => ({
				value,
				fallbackWsUrl: previous?.value.trim() ? previous.fallbackWsUrl : savedWsUrl,
			})),
		clear: () => setDraft(null),
	};
}

interface ConnectionCodeFieldProps {
	code: ReturnType<typeof useConnectionCode>;
	inputClassName?: string;
}

export function ConnectionCodeField({ code, inputClassName }: ConnectionCodeFieldProps) {
	const { t } = useTranslation();
	const statusId = useId();
	const { error, values } = code;
	const host = values ? tryParseUrl(values.wsUrl)?.host : undefined;

	return (
		<div className="flex flex-col gap-2">
			<label className="font-display text-xs tracking-wide" htmlFor="connection-code">
				{t("connection.quickPaste")}
			</label>
			<Input
				id="connection-code"
				name="connectionCode"
				value={code.value}
				autoComplete="off"
				autoCorrect="off"
				autoCapitalize="none"
				spellCheck={false}
				aria-invalid={Boolean(error)}
				aria-describedby={statusId}
				onChange={(event) => code.onChange(event.target.value)}
				placeholder={t("connection.quickPaste_placeholder")}
				className={inputClassName}
			/>
			<p
				id={statusId}
				aria-live="polite"
				className={cn(
					"flex min-h-[2lh] items-start gap-1.5 text-xs font-text",
					error ? "text-destructive" : "text-muted-foreground",
					values && "text-foreground",
				)}
			>
				{values ? (
					<>
						<CircleCheck aria-hidden="true" className="mt-px size-3.5 shrink-0 text-success" />
						<span className="min-w-0 wrap-anywhere">
							<span className="block">
								{t("connection.quickPaste_ready", { id: values.guildId })}
							</span>
							<span className="block">{t("connection.quickPaste_host", { host })}</span>
						</span>
					</>
				) : (
					t(error ?? "connection.quickPaste_hint")
				)}
			</p>
		</div>
	);
}
