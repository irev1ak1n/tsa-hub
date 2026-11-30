import { useEffect, useRef, useState } from 'react';
import { now, ymd } from '../utils/date.js';
import { onResume } from '../utils/lifecycle.js';
import { msUntilNextDay } from '../utils/day.js';

// Today's date, kept current. A suspended app can be opened again days later
// without restarting, so "today" cannot be read just once. `onNewDay` receives
// the previous and new dates, to move anything that was pointing at today.
export default function useToday(onNewDay) {
    const [today, setToday] = useState(() => now());
    const todayRef = useRef(today);
    const onNewDayRef = useRef(onNewDay);
    onNewDayRef.current = onNewDay;

    useEffect(() => {
        let timer;
        const check = () => {
            const current = now();
            const previous = todayRef.current;
            if (ymd(current) !== ymd(previous)) {
                todayRef.current = current;
                setToday(current);
                onNewDayRef.current?.(previous, current);
            }
            clearTimeout(timer);
            timer = setTimeout(check, msUntilNextDay(current));
        };
        check();
        const off = onResume(check);
        return () => { clearTimeout(timer); off(); };
    }, []);

    return today;
}
