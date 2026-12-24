/** One CSV record may span several physical lines. Keep its original starting line. */
export function parseCsv(input: string) {
	const source = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
	const first = source.split("\n", 1)[0];
	const delimiter = first.includes(";") ? ";" : ",";
	const rows: { line: number; cells: string[]; malformed: boolean }[] = [];
	let line = 1,
		start = 1,
		field = "",
		cells: string[] = [],
		quoted = false,
		closed = false,
		malformed = false;
	for (let i = 0; i <= source.length; i++) {
		const c = source[i] ?? "\n";
		if (quoted && i < source.length) {
			if (c === '"') {
				if (source[i + 1] === '"') {
					field += '"';
					i++;
				} else {
					quoted = false;
					closed = true;
				}
			} else {
				field += c;
				if (c === "\n") line++;
			}
		} else if (c === delimiter || c === "\n") {
			cells.push(field.trim());
			field = "";
			closed = false;
			if (c === "\n") {
				if (cells.length > 1 || cells[0] || malformed || quoted)
					rows.push({ line: start, cells, malformed: malformed || quoted });
				cells = [];
				malformed = false;
				start = ++line;
			}
		} else if (c === '"' && !field && !closed) quoted = true;
		else {
			if (closed || c === '"') malformed = true;
			field += c;
		}
	}
	return rows;
}
