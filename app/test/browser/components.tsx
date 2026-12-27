import { NbButton } from "@memeover/ui/components/branded/nb-button";
import {
	Accordion,
	AccordionContent,
	AccordionItem,
	AccordionTrigger,
} from "@memeover/ui/components/ui/accordion";
import { Button } from "@memeover/ui/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogTitle,
	DialogTrigger,
} from "@memeover/ui/components/ui/dialog";
import { Input } from "@memeover/ui/components/ui/input";
import { Progress } from "@memeover/ui/components/ui/progress";
import { ScrollArea } from "@memeover/ui/components/ui/scroll-area";
import { MotionConfig } from "framer-motion";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ConfirmActionButton } from "../../src/components/confirm-action-button";
import { ColorPicker } from "../../src/windows/settings/components/color-picker";
import "../../src/App.css";
import "../../src/i18n";

function App() {
	const [clicks, setClicks] = useState(0),
		[color, setColor] = useState("#FFFFFF");
	return (
		<MotionConfig reducedMotion="user">
			<div style={{ padding: 40, maxWidth: 600 }}>
				<NbButton onClick={() => setClicks((c) => c + 1)}>Action</NbButton>
				<NbButton disabled>Disabled action</NbButton>
				<NbButton size="lg">Large action</NbButton>
				<output id="clicks">{clicks}</output>
				<ConfirmActionButton
					label="Delete"
					title="Delete this item?"
					description="The item will be removed."
					confirmLabel="Delete item"
					onConfirm={() => setClicks((c) => c + 10)}
				/>
				<Accordion multiple>
					<AccordionItem value="a">
						<AccordionTrigger>Accordion A</AccordionTrigger>
						<AccordionContent>Content A</AccordionContent>
					</AccordionItem>
					<AccordionItem value="b">
						<AccordionTrigger>Accordion B</AccordionTrigger>
						<AccordionContent>Content B</AccordionContent>
					</AccordionItem>
				</Accordion>
				<Dialog>
					<DialogTrigger render={<Button />}>Open dialog</DialogTrigger>
					<DialogContent closeLabel="Close">
						<DialogTitle>Test dialog</DialogTitle>
						<DialogDescription>Description</DialogDescription>
						<Input aria-label="Dialog input" />
						<DialogClose render={<Button />}>Done</DialogClose>
					</DialogContent>
				</Dialog>
				<ColorPicker value={color} onChange={setColor} onReset={() => setColor("#FFFFFF")} />
				<output id="color">{color}</output>
				<ScrollArea className="h-32" aria-label="Scrollable content">
					<div style={{ height: 600 }}>
						Scroll start<div style={{ paddingTop: 500 }}>Scroll end</div>
					</div>
				</ScrollArea>
				<Progress value={35} aria-label="Download progress" />
			</div>
		</MotionConfig>
	);
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
