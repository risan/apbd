import { doorJson, doorRegions } from '../../../lib/api.js';

export const getStaticPaths = () => doorRegions.map((region) => ({ params: { code: region.code }, props: { region } }));

export const GET = ({ props }) => Response.json(doorJson(props.region));
