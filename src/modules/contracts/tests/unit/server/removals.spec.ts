import { test } from "vite-plus/test";

import { deleteContract, bulkDeleteContracts } from "#modules/contracts/contracts.remote.ts";
import { contract } from "#modules/contracts/server/schema.ts";
import { as, north, organizationId, value, submit, call } from "#unit/lib/server/harness/index.ts";
import { checkRemoval } from "#unit/lib/server/undo/round-trip.test-support.ts";

const org = organizationId("north");
test("a contract comes back with its coverage, also in bulk", () =>
	as(north.owner, async () => {
		const id = await value<number>(
			"select c.id from contract c join contract_equipment e on e.contract_id=c.id where c.organization_id=? limit 1",
			[org],
		);
		await checkRemoval(org, contract, id, () => submit(deleteContract, { id: String(id) }));
		await checkRemoval(org, contract, id, () => call(bulkDeleteContracts, { ids: [id] }));
	}));
