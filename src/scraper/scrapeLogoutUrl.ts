import { currentAmazonRegion } from '~/amazonRegion';

import { loadRemoteDom } from './loadRemoteDom';

export const parseSignoutLink = (dom: Document): string => {
  const signoutLinkEl = dom.querySelector('#settings-link-logout')?.getAttribute('href');

  if (signoutLinkEl) {
    return signoutLinkEl;
  }

  throw new Error('Could not parse logout link');
};

type LogoutUrl = {
  url: string;
  isStillLoggedIn: boolean;
};

const scrapeLogoutUrl = async (): Promise<LogoutUrl> => {
  const region = currentAmazonRegion();
  const kindleReaderUrl = region.kindleReaderUrl;

  const { dom, didNavigateUrl } = await loadRemoteDom(kindleReaderUrl);

  let logoutUrl: string = null;
  const isStillLoggedIn = !didNavigateUrl.includes('signin');

  if (isStillLoggedIn) {
    const signoutHrefUrl = parseSignoutLink(dom);
    logoutUrl = `${kindleReaderUrl}${signoutHrefUrl}`;
  }

  return {
    url: logoutUrl,
    isStillLoggedIn,
  };
};

export default scrapeLogoutUrl;
