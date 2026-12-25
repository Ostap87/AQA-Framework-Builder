import { configure } from '@testing-library/react';

// On CI the test process has paused for several seconds (cause unknown). `waitFor` and `findBy*` then ran out of their
// default second before the page could react (a repeated notice is refilled after 100 ms), so they get more time. They still
// return as soon as the page shows what they wait for.
configure({ asyncUtilTimeout: 10_000 });
