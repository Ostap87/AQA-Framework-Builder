import { configure } from '@testing-library/react';

// A slow CI runner can pause a test process for several seconds. `waitFor` and `findBy*` then ran out of their default
// second before the page could react (a repeated notice is refilled after 100 ms), so they get more time. They still
// return as soon as the page shows what they wait for.
configure({ asyncUtilTimeout: 10_000 });
