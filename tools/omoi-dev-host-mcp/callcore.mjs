// Opt-in injection seam for the exact existing Dev Host MCP callCore(tool,args).
// No storage or authorization is owned here. Default is the legacy full result.
const stringify=value=>JSON.stringify(value,null,2)
function responsePayload(response){
  const result=response?.result
  if(!response?.freshness)return result
  if(result&&typeof result==='object'&&!Array.isArray(result))
    return {...result,freshness:response.freshness}
  return {result,freshness:response.freshness}
}
function originalMcpResult(response){
  if(!response?.ok){
    const error=response?.error??{code:'TOOL_FAILED'}
    return {isError:true,content:[{
      type:'text',text:stringify(response?.freshness&&!error.freshness
        ?{...error,freshness:response.freshness}:error)
    }]}
  }
  return {content:[{type:'text',text:stringify(responsePayload(response))}]}
}

export function makeMcpCallCore({
  handleRequest,projectMcpResult=null,getTrustedProjectionConfig=null,
  makeRequestId=()=>('mcp-'+Date.now())
}={}){
  if(typeof handleRequest!=='function')throw new TypeError('HANDLE_REQUEST_REQUIRED')
  return async function callCore(tool,args={}){
    // Preserve the existing id/version/tool/args protocol exactly.
    const response=await handleRequest({
      id:makeRequestId(),version:1,tool,args
    })
    const fallback=originalMcpResult(response)
    // Never consult storage policy or invoke projections for failed or
    // non-read Tool Registry results; preserve their original semantics.
    if (response?.ok!==true || response?.capability!=='READ_AUTO') return fallback
    if(typeof projectMcpResult!=='function' ||
        typeof getTrustedProjectionConfig!=='function')
      return fallback
    let config=null
    try {config=await getTrustedProjectionConfig({
      tool,capability:response?.capability,responseOk:response?.ok===true
    })} catch{return fallback}
    if (!config || config.allowProjection!==true) return fallback
    try {
      const output=await projectMcpResult({
        response,store:config.store,sourceRef:config.sourceRef,
        authorizeCapture:config.authorizeCapture,
        minArchiveBytes:config.minArchiveBytes??10*1024
      })
      return output?.value?.content?.[0]?.type==='text'?
        output.value:fallback
    } catch{return fallback}
  }
}
