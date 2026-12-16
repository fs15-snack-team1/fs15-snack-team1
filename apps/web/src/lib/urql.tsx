"use client";
import { Client, Provider, cacheExchange, fetchExchange } from "urql";

const client = new Client({
  url: `${process.env.NEXT_PUBLIC_API_URL}/graphql`,
  exchanges: [cacheExchange, fetchExchange],
  preferGetMethod: false,
});

export function UrqlProvider({ children }: { children: React.ReactNode }) {
  return <Provider value={client}>{children}</Provider>;
}
