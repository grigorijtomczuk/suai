export function deliveryClient(url,namespace) {
  return async (kind,id,message)=>{
    const receipt=Buffer.from(namespace+":"+id).toString("base64url");
    const sending=kind==="send";
    try {
      const response=await fetch(new URL("/messages/"+receipt,url),{
        signal:AbortSignal.timeout(2500),
        ...(sending?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(message)}:{})
      });
      const expected=sending?"accepted":"delivered";
      if(response.ok){
        const result=await response.json();
        if(result.status===expected&&result.receipt===receipt)return expected;
      }
    } catch {
      // The outcome can be unknown after a timeout; retries use the same receipt.
    }
    return sending?"failed":"unknown";
  };
}
