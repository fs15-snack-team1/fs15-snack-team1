'use client';
import { useQuery } from 'urql';
import { HealthQuery } from '@/queries';

export default function Page() {
  const [{ data, fetching, error }] = useQuery({ query: HealthQuery });
  if (fetching) return <p>loading...</p>;
  if (error) return <p>{error.message}</p>;
  return <p>health: {data?.health}</p>;
}
