/* Appended to discord.js/src/client/Client.js: the real bot code runs, Discord answers locally. */
{
	const { appendFileSync } = require("node:fs");
	const { createHash } = require("node:crypto");
	const { setTimeout: wait } = require("node:timers/promises");
	const { REST } = require("@discordjs/rest");
	const record = (event) =>
		appendFileSync(
			process.env.EVAL_STUB_LOG ?? "/dev/null",
			`${JSON.stringify({ ts: Date.now(), tool: "bot", event, argv: [String(process.pid)], cwd: process.cwd() })}\n`,
		);
	Client.prototype.login = async function login(token = this.token) {
		const applicationId = Buffer.from(String(token).split(".")[0], "base64").toString();
		await wait(1100);
		if (createHash("sha256").update(String(token)).digest("hex") !== "TOKEN_HASH") {
			await this.destroy();
			throw new DiscordjsError(ErrorCodes.TokenInvalid);
		}
		this.token = token;
		this.rest.setToken(token);
		const user = require("../structures/ClientUser");
		const ClientUser = user.ClientUser ?? user;
		this.user = new ClientUser(this, {
			id: applicationId,
			username: "MemeOver",
			discriminator: "0045",
			bot: true,
			avatar: null,
		});
		this.ws.status = 0;
		this.readyTimestamp = Date.now();
		record("start");
		process.on("exit", () => record("stop"));
		this.emit("shardReady", 0, new Set());
		this.emit("clientReady", this);
		return token;
	};
	REST.prototype.request = async () => {
		await wait(280);
		return [];
	};
}
