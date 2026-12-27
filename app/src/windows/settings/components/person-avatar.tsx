import { Avatar, AvatarFallback, AvatarImage } from "@memeover/ui/components/ui/avatar";
import { cn } from "@memeover/ui/lib/utils";
import { nameInitial } from "@/shared/helpers";

/** A Discord avatar, or the first letter of the name. Decorative: the name is written beside it. */
export function PersonAvatar({
	name,
	url,
	className,
}: {
	name: string;
	url: string;
	className?: string;
}) {
	return (
		<Avatar
			className={cn("size-9 shrink-0 border-2 border-foreground/30", className)}
			aria-hidden="true"
		>
			<AvatarImage src={url} alt="" />
			<AvatarFallback className="text-sm font-semibold">{nameInitial(name)}</AvatarFallback>
		</Avatar>
	);
}
