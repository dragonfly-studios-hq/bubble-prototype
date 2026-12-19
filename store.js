// One private demo per browser and deployment path. Nothing is sent to a server.
const BubbleStore = (() => {
  let db;
  async function load() {
    db=await new Promise((resolve,reject)=>{
      const request=indexedDB.open('bubble-walkthrough-v1:'+new URL('.',location.href).pathname,1);
      request.onupgradeneeded=()=>request.result.createObjectStore('demo');
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
      request.onblocked=()=>reject(new Error('Close other Bubble tabs to update storage.'));
    });
    return new Promise((resolve,reject)=>{
      const request=db.transaction('demo').objectStore('demo').get('snapshot');
      request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
    });
  }
  function write(snapshot) {
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('demo','readwrite'),store=tx.objectStore('demo');
      if(snapshot)store.put(snapshot,'snapshot');else store.delete('snapshot');
      tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
    });
  }
  return {load,write};
})();
