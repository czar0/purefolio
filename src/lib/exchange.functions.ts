import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { signedBalanceSchema } from "./exchange-api";
import { readSignedExchangeBalances } from "./exchange-balances.server";

export const fetchExchangeBalances = createServerFn({ method: "POST" })
  .inputValidator((data) => signedBalanceSchema.parse(data))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store, private");
    return readSignedExchangeBalances(data);
  });
