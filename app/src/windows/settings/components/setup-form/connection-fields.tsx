import { NbSwitch } from "@memeover/ui/components/branded/nb-switch";
import { Input } from "@memeover/ui/components/ui/input";
import { Label } from "@memeover/ui/components/ui/label";
import type {
	FormAsyncValidateOrFn,
	FormValidateOrFn,
	ReactFormExtendedApi,
} from "@tanstack/react-form";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { z } from "zod";
import { ConnectionCodeField, type useConnectionCode } from "./connection-code";
import { SetupSchema, type SetupValues } from "./schema";

type SetupFormApi = ReactFormExtendedApi<
	SetupValues,
	FormValidateOrFn<SetupValues> | undefined,
	FormValidateOrFn<SetupValues> | undefined,
	FormAsyncValidateOrFn<SetupValues> | undefined,
	FormValidateOrFn<SetupValues> | undefined,
	FormAsyncValidateOrFn<SetupValues> | undefined,
	FormValidateOrFn<SetupValues> | undefined,
	FormAsyncValidateOrFn<SetupValues> | undefined,
	FormValidateOrFn<SetupValues> | undefined,
	FormAsyncValidateOrFn<SetupValues> | undefined,
	FormAsyncValidateOrFn<SetupValues> | undefined,
	unknown
>;

interface ConnectionField {
	name: "wsUrl" | "guildId" | "token";
	label: string;
	placeholder: string;
	type?: "password";
	hint?: string;
}

interface ConnectionFieldsProps {
	form: SetupFormApi;
	code: ReturnType<typeof useConnectionCode>;
	/** Read-only text inputs retain focus if saving fails. */
	saving: boolean;
	defaultWsUrl: string;
	inputClassName: string;
	expertModeFirst?: boolean;
}

function fieldError(errors: unknown[]): ReactNode {
	if (errors.length === 0) return null;
	return <p className="text-xs text-destructive font-text">{String(errors[0])}</p>;
}

interface RevalidatedField {
	state: { meta: { errorMap: { onBlur?: unknown } } };
	handleChange: (value: string) => void;
	validate: (cause: "blur") => unknown;
}

// Clear a displayed blur error as soon as the value is corrected. Clearing it only on blur would
// shift the submit button between mousedown and mouseup, and the click would be lost.
function changeAndRevalidate(field: RevalidatedField, value: string): void {
	field.handleChange(value);
	if (field.state.meta.errorMap.onBlur) field.validate("blur");
}

export function ConnectionCredentialsFields({
	form,
	code,
	saving,
	defaultWsUrl,
	inputClassName,
	expertModeFirst = false,
}: ConnectionFieldsProps) {
	const { t } = useTranslation();
	const validateField = (schema: z.ZodType, value: string): string | undefined => {
		const result = schema.safeParse(value);
		return result.success ? undefined : t(result.error.issues[0]?.message ?? "");
	};
	const fields: ConnectionField[] = [
		{ name: "wsUrl", label: t("connection.wsUrl"), placeholder: defaultWsUrl },
		{
			name: "guildId",
			label: t("connection.guildId"),
			placeholder: "123456789012345678",
			hint: t("connection.guildId_hint"),
		},
		{
			name: "token",
			label: t("connection.token"),
			placeholder: "••••••••••••••••",
			type: "password",
		},
	];
	const expertSwitch = (
		<form.Field name="expertMode">
			{(field) => (
				<div className="flex items-center justify-between gap-4">
					<div className="flex flex-col gap-0.5">
						<Label
							htmlFor={field.name}
							className="font-display tracking-wide text-xs cursor-pointer"
						>
							{t("connection.expertMode")}
						</Label>
						<p className="text-xs text-muted-foreground font-text">
							{t("connection.expertMode_hint")}
						</p>
					</div>
					<NbSwitch
						id={field.name}
						checked={field.state.value}
						disabled={saving}
						onCheckedChange={(checked) => field.handleChange(checked)}
						className="shrink-0"
					/>
				</div>
			)}
		</form.Field>
	);

	return (
		<>
			{expertModeFirst && expertSwitch}
			<form.Subscribe selector={(s) => s.values.expertMode}>
				{(expertMode) => (
					<div className="memo-connection-fields">
						<div className="memo-connection-pane" inert={expertMode}>
							<ConnectionCodeField inputClassName={inputClassName} code={code} readOnly={saving} />
						</div>
						<div className="memo-connection-pane" inert={!expertMode}>
							<div className="flex flex-col gap-4">
								{fields.map((entry) => (
									<form.Field
										key={entry.name}
										name={entry.name}
										validators={{
											// A submission runs it too.
											onBlur: ({ value }) => validateField(SetupSchema.shape[entry.name], value),
										}}
									>
										{(field) => (
											<div className="flex flex-col gap-2">
												<Label htmlFor={field.name} className="font-display tracking-wide text-xs">
													{entry.label}
												</Label>
												<Input
													id={field.name}
													type={entry.type}
													placeholder={entry.placeholder}
													value={field.state.value}
													readOnly={saving}
													onBlur={field.handleBlur}
													onChange={(e) => changeAndRevalidate(field, e.target.value)}
													className={inputClassName}
												/>
												{entry.hint && (
													<p className="text-xs text-muted-foreground">{entry.hint}</p>
												)}
												{field.state.meta.isTouched && fieldError(field.state.meta.errors)}
											</div>
										)}
									</form.Field>
								))}
							</div>
						</div>
					</div>
				)}
			</form.Subscribe>

			{!expertModeFirst && expertSwitch}
		</>
	);
}
