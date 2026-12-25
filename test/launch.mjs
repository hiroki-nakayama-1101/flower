import {chromium} from 'playwright-core';

export function launch(){
  return chromium.launch({
    channel:'chrome',
    headless:true,
    args:[
      '--disable-background-networking','--disable-component-update','--disable-sync',
      '--disable-domain-reliability','--no-proxy-server','--disable-extensions',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      '--enable-unsafe-swiftshader'
    ]
  });
}
