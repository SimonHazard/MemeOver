import { normalizeOfficialBotWsUrl, parseConnectionCode, tryParseUrl } from "@memeover/shared";
import { Input } from "@memeover/ui/components/ui/input";
import { cn } from "@memeover/ui/lib/utils";
import { CircleCheck } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { SetupSchema } from "./schema";

export function useConnectionCode(savedWsUrl: string) {
	const [draft, setDraft] = useState<{ value: string; fallbackWsUrl: string | null } | null>(null);
	const value = draft?.value ?? "";
	const parsed = parseConnectionCode(value);
	const fallbackChanged = draft !== null && draft.fallbackWsUrl !== savedWsUrl;
	if (fallbackChanged && draft.fallbackWsUrl !== null) {
		// Keep the implicit destination invalid until the field is cleared, even if the bot changes back.
		setDraft({ ...draft, fallbackWsUrl: null });
	}
	const needsNewCode = fallbackChanged && parsed?.wsUrl === undefined;
	const result =
		parsed && !needsNewCode
			? SetupSchema.safeParse({
					...parsed,
					wsUrl: normalizeOfficialBotWsUrl(parsed.wsUrl ?? savedWsUrl),
					expertMode: false,
				})
			: null;
	const values = result?.success ? result.data : null;
	const host = tryParseUrl(values?.wsUrl ?? savedWsUrl)?.host;
	const invalidField = result?.error?.issues[0]?.path[0];
	let error: string | null = null;
	if (value.trim() && !values) {
		if (needsNewCode && host) error = "connection.quickPaste_changedDestination";
		else if (needsNewCode || invalidField === "wsUrl") error = "connection.quickPaste_invalidUrl";
		else if (invalidField === "token") error = "connection.quickPaste_missingToken";
		else error = "connection.quickPaste_invalid";
	}

	return {
		value,
		values,
		error,
		host,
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
	readOnly: boolean;
	inputClassName?: string;
}

export function ConnectionCodeField({ code, readOnly, inputClassName }: ConnectionCodeFieldProps) {
	const { t } = useTranslation();
	const statusId = useId();
	const { error, host, values } = code;

	return (
		<div className="flex flex-col gap-2">
			<label className="font-display text-xs tracking-wide" htmlFor="connection-code">
				{t("connection.quickPaste")}
			</label>
			<Input
				id="connection-code"
				name="connectionCode"
				value={code.value}
				readOnly={readOnly}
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
					"flex min-h-[2lh] items-start gap-1.5 wrap-anywhere text-xs font-text",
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
					t(error ?? "connection.quickPaste_hint", { host })
				)}
			</p>
		</div>
	);
}
