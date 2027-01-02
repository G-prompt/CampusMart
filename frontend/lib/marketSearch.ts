const topics:string[][]=[["Cosmetics & Deodorants", "perfume perfumes perfumeoil scents oils fragrance fragrances cologne scent bodymist mist mists oud parfum edp edt attar spray", "victoria secret,victorias secret,victoria s secret,mosuf,mosuff,mousuf,mousouf,lattafa,oud,body mist,body spray,parfum,fragrance,cologne"], ["Cosmetics & Deodorants", "makeup cosmetics lipstick foundation skincare lotion cream deodorant rollon sunscreen powder lipgloss lip gloss", "lip gloss,roll on"], ["Hair & Beauty", "hair wig wigs weave extensions attachment shampoo conditioner bonnet braids", "human hair,hair oil"], ["Clothes & Accessories", "shirt shirts tee tees tshirt polo fashion dress dresses denim jeans trousers top tops skirt hoodie hoodies cap caps hat hats gown jacket shorts wears clothing clothes", "ralph lauren,versace,t shirt"], ["Jewellery & Accessories", "jewellery jewelry watch watches wristwatch necklace earrings earring chain ring bracelet anklet shades sunglasses", ""], ["Shoes & Bags", "slipper slippers slide slides sandals sandal sneaker sneakers shoes shoe boot boots crocs footwear", "nike,adidas,footwear,crocs"], ["Shoes & Bags", "bags bag purse handbag backpacks backpack tote luggage", "school bag"], ["Technology", "phone phones smartphone smartphones iphone android samsung mobile handset", "iphone,samsung,tecno,infinix,redmi"], ["Technology", "laptop laptops computer computers pc macbook desktop", "macbook,thinkpad"], ["Technology", "charger chargers cable usb earphone earphones headphone headphones earbuds airpods powerbank electronics tech tablet gadgets keyboard mouse monitor speaker adapter ssd", "power bank"], ["Food & Drink", "food rice jollof meal meals lunch dinner breakfast snacks snack chicken cake cakes shawarma pizza drinks drink juice bread noodles pastries water", ""], ["Books", "books textbook textbooks book novel novels revision handout handouts academic", ""], ["Events", "ticket tickets party concert show event events", ""], ["Home & Hostel Essentials", "bed bedding bedsheet hostel pillow mattress fan bucket kitchen pot pots cooker kettle furniture chair", ""], ["Utilities & Everyday Essentials", "utility utilities torch battery extension socket batteries umbrella", ""], ["Printing & Stationery", "pen pens paper notebook notebooks stationery stationary notepad pencil calculator marker photocopy printing", ""], ["Fitness & Sports", "fitness sports sport gym football jersey workout dumbbell", ""], ["Barbering & Grooming", "barber barbers haircut haircuts grooming shave fade", ""], ["Beauty & Personal Care Services", "hairstylist braiding salon makeup manicure pedicure nails lashes stylist", ""], ["Tutoring & Academic Services", "tutor tutoring lesson lessons tutorial tutorials coaching", ""], ["Design & Digital Services", "web website developer design designer graphics logo coding branding", ""], ["Photography & Media", "photo photos photographer photography shoot photoshoot video videographer", ""], ["Repairs & Technical Services", "repair repairs fix technician fixing", ""], ["Laundry & Cleaning", "wash laundry cleaning ironing cleaner drycleaning", ""], ["Transportation & Errands", "dispatch logistics delivery transport ride errands courier", ""]]
function plain(v:string){
 return v.toLowerCase().replace(/[^a-z0-9]+/g," ").trim()
}
type Item={title:string;category:string;description?:string|null;seller?:string|null;shopName?:string|null}
export function rankFor(query:string){
 const q=plain(query),words=q.split(" ").filter(w=>w.length>1)
 const groups=topics.filter(([,keys])=>keys.split(" ").some(key=>words.includes(key)))
 return (item:Item)=>{
   if(!query.trim())return 1
   if(!q)return 0
   const title=plain(item.title),details=plain([item.description,item.shopName,item.seller].join(" "))
   const text=" "+title+" "+details+" "
   if(title===q)return 6
   if((" "+title+" ").includes(" "+q+" "))return 5
   if(title.includes(q)||(" "+details+" ").includes(" "+q+" "))return 4
   if(words.length>1&&words.every(w=>text.includes(" "+w+" ")))return 3
   let score=plain(item.category).includes(q)?1:0
   for(const [category,,aliases] of groups){
     if(category!==item.category)continue
     if(aliases.split(",").some(a=>a&&text.includes(" "+a+" ")))return 2
     score=1
   }
   return score
 }
}
