
const bcrypt = require("bcryptjs");

const stdin = process.stdin;
let password = "";
let finished = false;

if (!stdin.isTTY || !stdin.setRawMode) {
    console.error("Please run this script in an interactive terminal.");
    process.exit(1);
}

console.log("Enter your new Admin password (input is hidden):");

stdin.setRawMode(true);
stdin.resume();
stdin.setEncoding("utf8");

stdin.on("data", async (chunk) => {
    if (finished) return;

    for (const char of chunk) {
        if (char === "\u0003") {
            finished = true;
            stdin.setRawMode(false);
            console.log("\nCancelled.");
            process.exit(0);
        }

        if (char === "\r" || char === "\n") {
            if (!password) {
                console.log("\nPassword cannot be empty. Try again.");
                continue;
            }

            finished = true;
            stdin.setRawMode(false);
            stdin.pause();

            try {
                const hash = await bcrypt.hash(password, 12);
                password = "";
                console.log("\nGenerated bcrypt hash:\n");
                console.log(hash);
                console.log("\nCopy this hash into the Admin document's password field.");
            } catch (error) {
                password = "";
                console.error("Hash generation failed:", error.message);
                process.exitCode = 1;
            }

            break;
        }

        if (char === "\u007f" || char === "\b") {
            password = password.slice(0, -1);
        } else if (char >= " ") {
            
            password += char;
        }
    }
});
