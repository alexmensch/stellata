import { describeCommittedRoundTrip } from '../../util/tsv/committed-round-trip';
import { COMPONENT_LEDGER } from './component-ledger-tsv';
import { BINDING_REVIEW } from './binding-review-tsv';
import { PAIR_REVIEW } from './pair-review-tsv';
import { V70A_LISTED } from './v70a-listed-tsv';
import { RELEASE_CHANGE_LIST } from './release-baseline/release-changes-tsv';
import { RELEASE_REKEYS } from './release-baseline/release-rekeys-tsv';
import { MEMBERSHIP_MANIFEST } from './membership-manifest-tsv';

describeCommittedRoundTrip(MEMBERSHIP_MANIFEST);
describeCommittedRoundTrip(COMPONENT_LEDGER);
describeCommittedRoundTrip(BINDING_REVIEW);
describeCommittedRoundTrip(RELEASE_CHANGE_LIST);
describeCommittedRoundTrip(RELEASE_REKEYS);
describeCommittedRoundTrip(PAIR_REVIEW);
describeCommittedRoundTrip(V70A_LISTED);
