import { renderHook, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";
import { ServicesProvider, useServices } from "./services";

it("starts the demo from the address, with the admin and a step that fails", async () => {
  history.replaceState(null, "", "/?demo=admin&fail=deposit");
  const { result } = renderHook(useServices, { wrapper: ServicesProvider });
  await waitFor(() => expect(result.current).not.toBeNull(), { timeout: 5000 });
  const { demo, exchange, vault, wallet } = result.current;
  expect([demo, wallet?.address]).toEqual([true, await exchange.admin()]);
  await expect(vault.deposit(wallet as never, 1)).rejects.toMatchObject({ refusal: "offline" });
});
