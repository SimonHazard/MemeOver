import type { ParsedConnectionCode } from "@memeover/shared";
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
import { Collapsible } from "@/components/motion/collapsible";
import { ConnectionCodeField } from "./connection-code";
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

type FieldName = "wsUrl" | "guildId" | "token";

interface ConnectionFieldsProps {
	form: SetupFormApi;
	defaultWsUrl: string;
	inputClassName: string;
	wsUrlPlaceholder?: string;
	renderFieldShell?: (children: ReactNode, fieldName: FieldName) => ReactNode;
	onCodeChange?: (parsed: ParsedConnectionCode | null) => void;
}

function defaultFieldShell(children: ReactNode): ReactNode {
	return <div className="flex flex-col gap-2">{children}</div>;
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

export function validateSetupField(
	schema: z.ZodType,
	value: string,
	translate: (key: string) => string,
): string | undefined {
	const result = schema.safeParse(value);
	return result.success ? undefined : translate(result.error.issues[0]?.message ?? "");
}

/** Fills the hidden fields from a setup code. A code without an address targets the official bot. */
export function applyConnectionCodeToForm(
	form: SetupFormApi,
	parsed: ParsedConnectionCode,
	defaultWsUrl: string,
): void {
	form.setFieldValue("guildId", parsed.guildId);
	form.setFieldValue("token", parsed.token);
	form.setFieldValue("wsUrl", parsed.wsUrl ?? defaultWsUrl);
}

/**
 * The classic connection: one setup code by default, or the address, server ID and token as
 * separate fields in expert mode. The caller owns the submit button; in code mode it should wait
 * for `onCodeChange` to report a readable code, since the hidden fields may hold the saved values.
 */
export function ConnectionCredentialsFields({
	form,
	defaultWsUrl,
	inputClassName,
	wsUrlPlaceholder = defaultWsUrl,
	renderFieldShell = defaultFieldShell,
	onCodeChange,
}: ConnectionFieldsProps) {
	const { t } = useTranslation();
	const validateField = (schema: z.ZodType, value: string): string | undefined =>
		validateSetupField(schema, value, t);

	return (
		<>
			<form.Subscribe selector={(s) => s.values.expertMode}>
				{(expertMode) => (
					<>
						<Collapsible keepMounted open={!expertMode}>
							<ConnectionCodeField
								inputClassName={inputClassName}
								onChange={(parsed) => {
									if (parsed) applyConnectionCodeToForm(form, parsed, defaultWsUrl);
									onCodeChange?.(parsed);
								}}
							/>
						</Collapsible>
						<Collapsible keepMounted open={expertMode}>
							<div className="flex flex-col gap-4">
								<form.Field
									name="wsUrl"
									validators={{
										onBlur: ({ value }) => validateField(SetupSchema.shape.wsUrl, value),
										onSubmit: ({ value }) => validateField(SetupSchema.shape.wsUrl, value),
									}}
								>
									{(field) =>
										renderFieldShell(
											<>
												<Label htmlFor={field.name} className="font-display tracking-wide text-xs">
													{t("connection.wsUrl")}
												</Label>
												<Input
													id={field.name}
													placeholder={wsUrlPlaceholder}
													value={field.state.value}
													onBlur={field.handleBlur}
													onChange={(e) => changeAndRevalidate(field, e.target.value)}
													className={inputClassName}
												/>
												{field.state.meta.isTouched && fieldError(field.state.meta.errors)}
											</>,
											"wsUrl",
										)
									}
								</form.Field>

								<form.Field
									name="guildId"
									validators={{
										onBlur: ({ value }) => validateField(SetupSchema.shape.guildId, value),
										onSubmit: ({ value }) => validateField(SetupSchema.shape.guildId, value),
									}}
								>
									{(field) =>
										renderFieldShell(
											<>
												<Label htmlFor={field.name} className="font-display tracking-wide text-xs">
													{t("connection.guildId")}
												</Label>
												<Input
													id={field.name}
													placeholder="123456789012345678"
													value={field.state.value}
													onBlur={field.handleBlur}
													onChange={(e) => changeAndRevalidate(field, e.target.value)}
													className={inputClassName}
												/>
												<p className="text-xs text-muted-foreground">
													{t("connection.guildId_hint")}
												</p>
												{field.state.meta.isTouched && fieldError(field.state.meta.errors)}
											</>,
											"guildId",
										)
									}
								</form.Field>

								<form.Field
									name="token"
									validators={{
										onBlur: ({ value }) => validateField(SetupSchema.shape.token, value),
										onSubmit: ({ value }) => validateField(SetupSchema.shape.token, value),
									}}
								>
									{(field) =>
										renderFieldShell(
											<>
												<Label htmlFor={field.name} className="font-display tracking-wide text-xs">
													{t("connection.token")}
												</Label>
												<Input
													id={field.name}
													type="password"
													placeholder="••••••••••••••••"
													value={field.state.value}
													onBlur={field.handleBlur}
													onChange={(e) => changeAndRevalidate(field, e.target.value)}
													className={inputClassName}
												/>
												{field.state.meta.isTouched && fieldError(field.state.meta.errors)}
											</>,
											"token",
										)
									}
								</form.Field>
							</div>
						</Collapsible>
					</>
				)}
			</form.Subscribe>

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
							onCheckedChange={(checked) => field.handleChange(checked)}
							className="shrink-0"
						/>
					</div>
				)}
			</form.Field>
		</>
	);
}
