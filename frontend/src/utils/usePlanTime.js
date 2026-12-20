import { useEffect, useState } from 'react';

// Plans can expire without a new Firestore snapshot.
export default function usePlanTime() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
